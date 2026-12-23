// 分集检索与用户自建分组（2026-12-11，TASK-20261211-006）：“出片”页左侧分集列表和“剪辑”页的分集选择共用。
// 一个分集最多属于一个分组，没分组的显示在“未分组”；分组存在后端（data/video-studio/episode-groups.json），
// 折叠状态只是本机浏览器的显示偏好，存在 localStorage。检索只在前端：按编号、中英文标题（以及所在分组名）过滤。
// 同日追加拖动排序：拖分集调组内顺序或拖到别的分组/未分组，拖分组标题调分组顺序；⋯ 菜单有上移/下移。顺序存在后端，只影响列表，不改集数。
// 同日追加（TASK-20261211-008）：⋯ 菜单里“改名”（只改标题）和“删除这一集”（整集移到回收站，删前确认）。
import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { api, type EpisodeGroup, type EpisodeGroups, type EpisodeStatus } from './api';
import { fmt } from './i18n';
import { errText, useT } from './shared';
import { NameInput } from './autosave';

const UNGROUPED = '__ungrouped';
const COLLAPSE_KEY = 'tv-ep-groups-collapsed';
const norm = (s: string) => s.normalize('NFKC').toLowerCase();

/** 空格分开的每个词都要出现在 编号 / 标题 / 集数 / 分组名 里；不分大小写，全角半角视为相同 */
export function matchEpisode(e: EpisodeStatus, groupName: string, q: string) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm([e.id, e.title, e.episode ?? '', groupName].join(' '));
  return words.every((w) => hay.includes(w));
}

function useCollapsed() {
  const [set, setSet] = useState<Set<string>>(() => {
    try { const v = JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '[]'); return new Set(Array.isArray(v) ? v.map(String) : []); } catch { return new Set(); }
  });
  const write = (next: Set<string>) => { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...next])); setSet(next); };
  return {
    has: (k: string) => set.has(k),
    toggle: (k: string) => { const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); write(n); },
    setAll: (keys: string[], collapsed: boolean) => write(collapsed ? new Set(keys) : new Set())
  };
}

interface Section { key: string; group: EpisodeGroup | null; name: string; items: EpisodeStatus[] }
type Drag = { kind: 'episode' | 'group'; id: string };
type Hint = { kind: 'row'; id: string; after: boolean } | { kind: 'into'; key: string } | { kind: 'group'; id: string; after: boolean };
/** 鼠标在元素下半部分：放到它后面 */
const lowerHalf = (ev: ReactDragEvent) => { const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); return ev.clientY > r.top + r.height / 2; };

/** 和后端共享契约 EPISODE_TITLE_MAX 一致 */
const EPISODE_TITLE_MAX = 40;

/** 检索框 + 按分组折叠的分集列表 + 分组管理（新建、改名、删除、移入移出）+ 分集改名、删除 */
export function EpisodeBrowser({ episodes, groups, selected, onSelect, onGroups, onEpisodesChanged, autoFocus = false }: {
  episodes: EpisodeStatus[]; groups: EpisodeGroups | null | undefined; selected: string;
  onSelect: (id: string) => void; onGroups: (g: EpisodeGroups) => void;
  /** 分集改了名或被删掉后调用，由页面重新取分集列表（删掉的是当前分集时，页面会自己切到第一集） */
  onEpisodesChanged?: () => void; autoFocus?: boolean;
}) {
  const t = useT();
  const G = t.grp;
  const [q, setQ] = useState('');
  const collapsed = useCollapsed();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [menu, setMenu] = useState<string | null>(null);              // 正在移动哪个分集
  const [creating, setCreating] = useState<string[] | null>(null);    // 新建分组表单（带上要移入的分集）
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const menuRef = useRef<HTMLLIElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [epRenaming, setEpRenaming] = useState<string | null>(null);  // 正在改名的分集
  const [note, setNote] = useState('');                              // 删完后的提示（回收站位置）

  // 点到这一行（含 ⋯ 按钮和菜单）外面就关掉
  useEffect(() => {
    if (!menu) return;
    const down = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(null); };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [menu]);

  const gl = groups?.groups || [];
  // 按后端给的顺序排（分组、组内、未分组）；后端还没列到的分集（例如刚新建）接在未分组最后
  const sections: Section[] = useMemo(() => {
    const byId = new Map(episodes.map((e) => [e.id, e]));
    const seen = new Set<string>();
    const take = (ids: string[]) => ids.flatMap((id) => { const e = byId.get(id); if (!e || seen.has(id)) return []; seen.add(id); return [e]; });
    const gs = (groups?.groups || []).map((g) => ({ key: g.id, group: g, name: g.name, items: take(g.episodes) }));
    const un = take(groups?.ungrouped || []);
    return [...gs, { key: UNGROUPED, group: null, name: G.ungrouped, items: [...un, ...episodes.filter((e) => !seen.has(e.id))] }];
  }, [groups, episodes, G.ungrouped]);
  const searching = q.trim() !== '';
  const shown = sections.map((s) => ({ ...s, items: searching ? s.items.filter((e) => matchEpisode(e, s.group?.name || '', q)) : s.items }));
  const found = shown.flatMap((s) => s.items);
  const groupOf = (id: string) => sections.find((s) => s.items.some((e) => e.id === id))?.group || null;

  const mutate = async (fn: () => Promise<EpisodeGroups>) => {
    setBusy(true); setErr(''); setNote('');
    try { const r = await fn(); onGroups({ groups: r.groups, ungrouped: r.ungrouped }); return true; }
    catch (e) { setErr(errText(e)); return false; }
    finally { setBusy(false); }
  };
  const move = (ids: string[], group: string | null) => { setMenu(null); void mutate(() => api.assignGroup(ids, group)); };
  const startCreate = (ids: string[]) => { setMenu(null); setNewName(''); setErr(''); setCreating(ids); };

  // ---------- 分集改名、删除 ----------
  const startEpRename = (e: EpisodeStatus) => { setMenu(null); setErr(''); setNote(''); setEpRenaming(e.id); };
  const saveEpRename = async (id: string, epTitle: string) => {
    setBusy(true); setErr('');
    try { await api.renameEpisode(id, epTitle); setEpRenaming(null); onEpisodesChanged?.(); return true; }
    catch (x) { setErr(errText(x)); return false; }
    finally { setBusy(false); }
  };
  const removeEpisode = async (e: EpisodeStatus) => {
    setMenu(null);
    if (!window.confirm(fmt(G.confirmDeleteEp, { num: e.episode ?? '–', title: e.title, id: e.id }))) return;
    setBusy(true); setErr(''); setNote('');
    try {
      const r = await api.deleteEpisode(e.id);
      onGroups(r.episodeGroups);
      setNote(fmt(G.deletedEp, { title: r.title, trash: r.trash }));
      onEpisodesChanged?.();
    } catch (x) { setErr(errText(x)); }
    finally { setBusy(false); }
  };

  // ---------- 拖动排序 ----------
  const canDrag = !searching && !busy && !renaming && !epRenaming;
  const startDrag = (ev: ReactDragEvent, d: Drag) => {
    ev.stopPropagation();
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', d.id);   // Firefox 要有数据才开始拖
    setMenu(null);
    setDrag(d);
  };
  const endDrag = () => { setDrag(null); setHint(null); };
  const showHint = (h: Hint) => setHint((o) => (JSON.stringify(o) === JSON.stringify(h) ? o : h));
  /** 把分集放到 group（null 为未分组）的 before 前面；位置没变就不发请求 */
  const placeEpisode = (id: string, group: string | null, before: string | null) => {
    const cur = sections.find((s) => s.items.some((e) => e.id === id));
    if (cur && (cur.group?.id ?? null) === group) {
      const ids = cur.items.map((e) => e.id);
      if ((ids[ids.indexOf(id) + 1] ?? null) === before) return;
    }
    setMenu(null);
    void mutate(() => api.moveEpisodes([id], group, before));
  };
  const dropOnRow = (s: Section, target: string, after: boolean) => {
    if (drag?.kind !== 'episode' || drag.id === target) return;
    const ids = s.items.map((e) => e.id).filter((x) => x !== drag.id);
    const i = ids.indexOf(target);
    placeEpisode(drag.id, s.group?.id ?? null, after ? ids[i + 1] ?? null : target);
  };
  const dropGroup = (target: string, after: boolean) => {
    if (drag?.kind !== 'group' || drag.id === target) return;
    const now = gl.map((g) => g.id);
    const ids = now.filter((x) => x !== drag.id);
    ids.splice(ids.indexOf(target) + (after ? 1 : 0), 0, drag.id);
    if (ids.join() !== now.join()) void mutate(() => api.orderGroups(ids));
  };
  /** 拖到分组标题、空分组提示上：放进这一组的末尾 */
  const intoProps = (s: Section) => ({
    onDragOver: (ev: ReactDragEvent) => { if (drag?.kind !== 'episode') return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; showHint({ kind: 'into', key: s.key }); },
    onDrop: (ev: ReactDragEvent) => { if (drag?.kind !== 'episode') return; ev.preventDefault(); ev.stopPropagation(); placeEpisode(drag.id, s.group?.id ?? null, null); endDrag(); }
  });

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (menu || creating || renaming || epRenaming) { setMenu(null); setCreating(null); setRenaming(null); setEpRenaming(null); e.stopPropagation(); }
    else if (q) { setQ(''); e.stopPropagation(); }
  };

  const row = (e: EpisodeStatus, s: Section) => {
    const group = s.group;
    const ids = s.items.map((x) => x.id);
    const i = ids.indexOf(e.id);
    const h = hint?.kind === 'row' && hint.id === e.id ? (hint.after ? ' is-drop-after' : ' is-drop-before') : '';
    return <li key={e.id} className={'tv-eb-row' + (drag?.kind === 'episode' && drag.id === e.id ? ' is-dragging' : '') + h} ref={menu === e.id ? menuRef : undefined}
      draggable={canDrag} onDragStart={(ev) => startDrag(ev, { kind: 'episode', id: e.id })} onDragEnd={endDrag}
      onDragOver={(ev) => { if (drag?.kind !== 'episode') return; ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = 'move'; showHint({ kind: 'row', id: e.id, after: lowerHalf(ev) }); }}
      onDrop={(ev) => { if (drag?.kind !== 'episode') return; ev.preventDefault(); ev.stopPropagation(); dropOnRow(s, e.id, lowerHalf(ev)); endDrag(); }}>
    {epRenaming === e.id ? <div className="tv-eb-eprename">
      <NameInput value={e.title} max={EPISODE_TITLE_MAX} label={G.epTitle + ' · ' + e.id} onSave={(v) => saveEpRename(e.id, v)} onCancel={() => setEpRenaming(null)} />
      <small className="tv-muted">{fmt(G.epRenameHint, { id: e.id })}</small>
    </div> : <div className="tv-eb-line">
      <span className={'tv-eb-grip' + (canDrag ? '' : ' is-off')} title={canDrag ? G.drag : undefined} aria-hidden>⠿</span>
      <button type="button" className={'tv-ep ' + (e.id === selected ? 'is-active' : '')} aria-current={e.id === selected ? 'true' : undefined} onClick={() => onSelect(e.id)}>
        <span className="tv-ep-num">{e.episode ?? '–'}</span><span className="tv-ep-title">{e.title}<small>{e.id}</small></span>
        {Object.values(e.formats).some((f) => f.video) ? <span className="tv-ep-dot" /> : null}
      </button>
      <button type="button" className="tv-eb-more" disabled={busy} aria-haspopup="menu" aria-expanded={menu === e.id} title={fmt(G.more, { title: e.title })} aria-label={fmt(G.more, { title: e.title })}
        onClick={() => setMenu(menu === e.id ? null : e.id)}>⋯</button>
    </div>}
    {menu === e.id ? <div className="tv-eb-menu" role="menu">
      {group ? <small className="tv-muted">{fmt(G.inGroup, { name: group.name })}</small> : null}
      {!searching && i > 0 ? <button type="button" role="menuitem" onClick={() => placeEpisode(e.id, group?.id ?? null, ids[i - 1])}>↑ {G.up}</button> : null}
      {!searching && i >= 0 && i < ids.length - 1 ? <button type="button" role="menuitem" onClick={() => placeEpisode(e.id, group?.id ?? null, ids[i + 2] ?? null)}>↓ {G.down}</button> : null}
      {gl.filter((g) => g.id !== group?.id).map((g) => <button type="button" role="menuitem" key={g.id} onClick={() => move([e.id], g.id)}>{G.moveTo} {g.name}</button>)}
      {group ? <button type="button" role="menuitem" onClick={() => move([e.id], null)}>{G.moveOut}</button> : null}
      <button type="button" role="menuitem" className="is-new" onClick={() => startCreate([e.id])}>＋ {G.moveNew}</button>
      <hr />
      <button type="button" role="menuitem" onClick={() => startEpRename(e)}>✎ {G.epRename}</button>
      <button type="button" role="menuitem" className="is-danger" onClick={() => { void removeEpisode(e); }}>🗑 {G.epDelete}</button>
    </div> : null}
  </li>;
  };

  const head = (s: Section, open: boolean) => {
    const g = s.group;
    if (g && renaming === g.id) return <div className="tv-eb-head is-editing">
      <NameInput value={g.name} max={30} label={G.groupName} onCancel={() => setRenaming(null)}
        onSave={async (name) => { const ok = await mutate(() => api.renameGroup(g.id, name)); if (ok) setRenaming(null); return !!ok; }} />
    </div>;
    const hasCurrent = !open && s.items.some((e) => e.id === selected);
    const h = hint?.kind === 'into' && hint.key === s.key ? ' is-drop-into' : g && hint?.kind === 'group' && hint.id === g.id ? (hint.after ? ' is-drop-after' : ' is-drop-before') : '';
    return <div className={'tv-eb-head' + (drag?.kind === 'group' && drag.id === g?.id ? ' is-dragging' : '') + h}
      draggable={!!g && canDrag} onDragStart={(ev) => { if (g) startDrag(ev, { kind: 'group', id: g.id }); }} onDragEnd={endDrag}
      onDragOver={(ev) => {
        if (drag?.kind === 'episode') intoProps(s).onDragOver(ev);
        else if (drag?.kind === 'group' && g && drag.id !== g.id) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; showHint({ kind: 'group', id: g.id, after: lowerHalf(ev) }); }
      }}
      onDrop={(ev) => {
        if (drag?.kind === 'episode') intoProps(s).onDrop(ev);
        else if (drag?.kind === 'group' && g) { ev.preventDefault(); dropGroup(g.id, lowerHalf(ev)); endDrag(); }
      }}>
      {g ? <span className={'tv-eb-grip' + (canDrag ? '' : ' is-off')} title={canDrag ? G.dragGroup : undefined} aria-hidden>⠿</span> : null}
      <button type="button" className="tv-eb-toggle" aria-expanded={open} disabled={searching} onClick={() => collapsed.toggle(s.key)}>
        <i aria-hidden>{open ? '▾' : '▸'}</i><span>{s.name}</span><small>{fmt(G.count, { n: s.items.length })}</small>
        {hasCurrent ? <b className="tv-eb-cur" title={G.current} aria-label={G.current} /> : null}
      </button>
      {g ? <span className="tv-eb-acts">
        <button type="button" disabled={busy} title={G.rename} aria-label={G.rename + ' ' + g.name} onClick={() => { setRenaming(g.id); setErr(''); }}>✎</button>
        <button type="button" disabled={busy} title={G.remove} aria-label={G.remove + ' ' + g.name} onClick={() => {
          if (window.confirm(fmt(G.confirmRemove, { name: g.name, n: g.episodes.length }))) void mutate(() => api.deleteGroup(g.id));
        }}>×</button>
      </span> : null}
    </div>;
  };

  const allKeys = sections.filter((s) => s.group || s.items.length).map((s) => s.key);
  const allCollapsed = allKeys.length > 0 && allKeys.every((k) => collapsed.has(k));
  let body: ReactNode;
  if (!gl.length) {
    // 还没有分组：和原来一样的平铺列表
    body = <ul className="tv-eb-items">{shown[shown.length - 1].items.map((e) => row(e, shown[shown.length - 1]))}</ul>;
  } else {
    // 未分组为空时平常不显示；拖着分集时显示出来，好把分集拖出分组
    body = shown.filter((s) => (searching ? s.items.length > 0 : s.group || s.items.length > 0 || drag?.kind === 'episode')).map((s) => {
      const open = searching || !collapsed.has(s.key);
      return <section key={s.key} className={'tv-eb-group' + (s.group ? '' : ' is-ungrouped')}>
        {head(s, open)}
        {open ? s.items.length ? <ul className="tv-eb-items">{s.items.map((e) => row(e, s))}</ul>
          : <p className={'tv-muted tv-eb-empty' + (hint?.kind === 'into' && hint.key === s.key ? ' is-drop-into' : '')} {...intoProps(s)}>{s.group ? G.emptyGroup : G.dropUngrouped}</p> : null}
      </section>;
    });
  }

  return <div className="tv-eb" onKeyDown={onKey}>
    <div className="tv-eb-search">
      <input type="search" value={q} autoFocus={autoFocus} placeholder={G.search} aria-label={G.searchLabel}
        onChange={(e) => setQ(e.target.value)} onDrop={(e) => { if (drag) e.preventDefault(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); onSelect(found[0].id); } }} />
      {gl.length && !searching ? <button type="button" className="tv-link tv-eb-fold" onClick={() => collapsed.setAll(allKeys, !allCollapsed)}>{allCollapsed ? G.expandAll : G.collapseAll}</button> : null}
    </div>
    {searching ? <div className="tv-eb-found">
      <span className="tv-muted" role="status">{found.length ? fmt(G.found, { n: found.length }) : fmt(G.noMatch, { q: q.trim() })}</span>
      {found.length ? <select value="" disabled={busy} aria-label={fmt(G.moveFound, { n: found.length })} onChange={(e) => {
        const v = e.target.value;
        const ids = found.map((x) => x.id);
        if (v === '__new') startCreate(ids); else if (v === '__out') move(ids, null); else if (v) move(ids, v);
      }}>
        <option value="">{fmt(G.moveFound, { n: found.length })}</option>
        {gl.map((g) => <option key={g.id} value={g.id}>{G.moveTo} {g.name}</option>)}
        {found.some((e) => groupOf(e.id)) ? <option value="__out">{G.moveOut}</option> : null}
        <option value="__new">＋ {G.moveNew}</option>
      </select> : null}
    </div> : null}
    {body}
    {err ? <pre className="tv-error">{err}</pre> : null}
    {note ? <p className="tv-muted tv-eb-note" role="status">{note}</p> : null}
    {creating ? <form className="tv-eb-new" onSubmit={async (ev) => {
      ev.preventDefault();
      if (await mutate(() => api.createGroup(newName, creating))) { setCreating(null); setQ(''); }
    }}>
      <label>{creating.length ? fmt(G.newWith, { n: creating.length }) : G.newGroup}
        <input autoFocus required maxLength={30} value={newName} placeholder={G.groupName} onChange={(e) => setNewName(e.target.value)} /></label>
      <div className="tv-row"><button type="submit" className="tv-primary" disabled={busy}>{busy ? G.busy : G.create}</button><button type="button" onClick={() => setCreating(null)}>{G.cancel}</button></div>
    </form> : <button type="button" className="tv-add tv-eb-addgroup" disabled={busy} onClick={() => startCreate([])}>＋ {G.newGroup}</button>}
  </div>;
}

/** 剪辑页工具栏里的分集选择：按钮显示当前分集，点开是带检索和分组的弹层 */
export function EpisodePicker({ episodes, groups, value, onChange, onGroups, onEpisodesChanged }: {
  episodes: EpisodeStatus[]; groups: EpisodeGroups | null | undefined; value: string;
  onChange: (id: string) => void; onGroups: (g: EpisodeGroups) => void; onEpisodesChanged?: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // 打开时取一次最新分组（AI 或另一页可能刚改过）
    api.groups().then(onGroups).catch(() => {});
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const cur = episodes.find((e) => e.id === value);
  const g = groups?.groups.find((x) => x.episodes.includes(value));
  return <div className="tv-eb-picker" ref={ref}>
    <button type="button" className="tv-eb-pickbtn" aria-haspopup="dialog" aria-expanded={open} aria-label={t.grp.pick + (cur ? ' · ' + cur.title : '')} onClick={() => setOpen(!open)}>
      {g ? <small>{g.name} ›</small> : null}<b>{cur ? (cur.episode ?? '–') + ' · ' + cur.title : t.grp.pick}</b><i aria-hidden>▾</i>
    </button>
    {open ? <div className="tv-eb-pop" role="dialog" aria-label={t.grp.pick}>
      <EpisodeBrowser episodes={episodes} groups={groups} selected={value} onGroups={onGroups} onEpisodesChanged={onEpisodesChanged} autoFocus onSelect={(id) => { onChange(id); setOpen(false); }} />
    </div> : null}
  </div>;
}
