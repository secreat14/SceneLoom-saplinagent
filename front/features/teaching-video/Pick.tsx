// 可以选也可以自己填的输入框、角色和道具的选择（2026-12-21，TASK-20261221-004）。
// 道具和其他素材除了建模素材，还能选、导入本集的外部素材（TASK-20261221-005）。
import { useEffect, useId, useRef, useState } from 'react';
import type { AssetItem } from './api';
import { fmt } from './i18n';
import { MediaImport, MediaProgress, MediaThumb, useFileDrop, type EpisodeMedia } from './MediaTab';
import { useOptions } from './options';
import { usePT } from './shared';
import type { ShotAsset } from './storyboard';

export type LibItem = AssetItem & { thumb?: string };
/** 角色、道具对上素材库：先按素材名，再按显示名（还没做出来时写的是名字，做好以后自动对上） */
export const findAsset = (lib: LibItem[], name: string) => lib.find((a) => a.name === name) || lib.find((a) => a.label === name);
export const assetLabel = (lib: LibItem[], name: string) => findAsset(lib, name)?.label || name;

/** 输入框 + 建议：点开看全部建议，打字时按内容筛；不在建议里的直接填 */
export function Combo({ value, onChange, options, label, maxLength, placeholder, lazy }: {
  value: string; onChange: (v: string) => void; options: string[]; label: string; maxLength?: number; placeholder?: string;
  /** 回车、选中或离开时才交出去 */
  lazy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [at, setAt] = useState(-1);
  const [draft, setDraft] = useState(value);
  const id = useId();
  useEffect(() => { setDraft(value); }, [value]);
  const text = lazy ? draft : value;
  const q = text.trim().toLowerCase();
  const list = [...new Set(options.filter(Boolean))].filter((o) => !typed || !q || o.toLowerCase().includes(q)).slice(0, 30);
  const show = open && list.length > 0 && !(typed && list.length === 1 && list[0] === text);
  const commit = (v: string) => { if (v !== value) onChange(v); };
  const pick = (v: string) => { setDraft(v); commit(v); setOpen(false); setTyped(false); setAt(-1); };
  return <span className="tv-combo">
    <input role="combobox" aria-expanded={show} aria-controls={id} aria-autocomplete="list" aria-label={label} autoComplete="off" maxLength={maxLength} placeholder={placeholder} value={text}
      aria-activedescendant={show && at >= 0 ? id + '-' + at : undefined}
      onFocus={() => { setOpen(true); setTyped(false); setAt(-1); }} onClick={() => setOpen(true)}
      onChange={(e) => { setOpen(true); setTyped(true); setAt(-1); if (lazy) setDraft(e.target.value); else onChange(e.target.value); }}
      onBlur={() => { setOpen(false); if (lazy) { if (draft.trim()) commit(draft.trim()); else setDraft(value); } }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setAt((i) => list.length ? (i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + list.length) % list.length : -1); }
        else if (e.key === 'Enter' && show && at >= 0) { e.preventDefault(); pick(list[at]); }
        else if (e.key === 'Enter' && lazy) { e.preventDefault(); if (draft.trim()) pick(draft.trim()); }
        else if (e.key === 'Escape' && show) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
      }} />
    {show ? <span className="tv-combo-list" role="listbox" id={id}>{list.map((o, i) => <span role="option" id={id + '-' + i} key={o} aria-selected={o === text} className={i === at ? 'is-at' : ''}
      onMouseDown={(e) => { e.preventDefault(); pick(o); }}>{o}</span>)}</span> : null}
  </span>;
}

/** 数字框：可以先清空再打；填好才交出去，离开时还不合规就回到原来的数。empty：允许空着，等于 0 */
export function NumInput({ value, onChange, min, max, step = 1, label, empty }: { value: number; onChange: (n: number) => void; min: number; max: number; step?: number; label: string; empty?: string }) {
  const show = (n: number) => (empty !== undefined && !n ? '' : String(n));
  const [text, setText] = useState(show(value));
  const parse = (t: string) => { if (!t.trim()) return empty !== undefined ? 0 : null; const n = Number(t); return Number.isFinite(n) && n >= min && n <= max && (step < 1 || Number.isInteger(n)) ? n : null; };
  useEffect(() => { setText((t) => (parse(t) === value ? t : show(value))); }, [value]);
  return <input type="number" aria-label={label} min={min} max={max} step={step} placeholder={empty} value={text} className={parse(text) === null ? 'is-bad' : ''}
    onChange={(e) => { setText(e.target.value); const n = parse(e.target.value); if (n !== null && n !== value) onChange(n); }} onBlur={() => { if (parse(text) === null) setText(show(value)); }} />;
}

/** 从素材库选（点一下加上，再点去掉），也可以直接写一个还没做的新名字 */
function PickPanel({ lib, on, first, hide, newText, onToggle, onNew, onClose }: {
  lib: LibItem[]; on: (a: LibItem) => boolean; first: string[]; hide: (a: LibItem) => boolean; newText: string; onToggle: (a: LibItem) => void; onNew: (name: string) => void; onClose: () => void;
}) {
  const K = usePT().pick;
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const name = q.trim(), low = name.toLowerCase();
  const rank = (a: LibItem) => { const i = first.indexOf(a.name); return i < 0 ? 999 : i; };
  const list = lib.filter((a) => !hide(a) && (!low || a.label.toLowerCase().includes(low) || a.name.includes(low))).sort((a, b) => rank(a) - rank(b));
  const canNew = !!name && !lib.some((a) => a.label === name || a.name === name);
  const add = () => { onNew(name); setQ(''); };
  return <div className="tv-pick" ref={box} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
    <div className="tv-row">
      <input className="tv-grow" autoFocus maxLength={20} placeholder={K.search} aria-label={K.search} value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key !== 'Enter' || e.nativeEvent.isComposing) return; e.preventDefault(); if (list.length === 1 && !canNew) onToggle(list[0]); else if (canNew) add(); }} />
      {canNew ? <button type="button" onClick={add}>{fmt(newText, { n: name })}</button> : null}
      <button type="button" className="tv-link" onClick={onClose}>{K.done}</button>
    </div>
    {list.length ? <div className="tv-pick-grid">{list.map((a) => <button type="button" key={a.name} aria-pressed={on(a)} title={a.name} className={on(a) ? 'is-on' : ''} onClick={() => onToggle(a)}>
      {a.thumb ? <img alt="" loading="lazy" src={a.thumb} /> : <i aria-hidden="true">{a.label.slice(0, 1)}</i>}<span>{a.label}</span>
    </button>)}</div> : <small className="tv-muted">{lib.length ? fmt(canNew ? K.none : K.empty, { n: name }) : K.libOff}</small>}
  </div>;
}

/** 角色名里不能有的字符，和后端一致 */
const clean = (s: string) => s.replace(/["'`<>\\{}\u0000-\u001f\u007f]/g, '').replace(/^_+/, '').trim().slice(0, 20);

function Chip({ item, label, lib, cast, onRemove }: { item?: LibItem; label: string; lib: LibItem[]; cast?: boolean; onRemove: () => void }) {
  const P = usePT();
  const isNew = !item && lib.length > 0;
  return <span className={'tv-sb-asset' + (cast ? ' is-cast' : '') + (isNew ? ' is-new' : '')}>
    {item?.thumb ? <img alt="" src={item.thumb} /> : null}{item?.label || label}{isNew ? <small title={P.pick.newHint}>{P.sb.newAsset}</small> : null}
    <button type="button" className="tv-link" title={P.sb.remove} aria-label={P.sb.remove + ' ' + (item?.label || label)} onClick={onRemove}>×</button>
  </span>;
}

/** 角色：素材库里任何一个，或者还没做出来的（写名字） */
export function CastField({ lib, value, onChange, empty, taken = [] }: { lib: LibItem[]; value: string[]; /** 一个都没选时的说明 */ empty?: string; onChange: (v: string[]) => void; /** 已经当道具用了的 */ taken?: string[] }) {
  const P = usePT();
  const K = P.pick;
  const used = useOptions().cast;
  const [open, setOpen] = useState(false);
  const has = (a: LibItem) => value.some((x) => findAsset(lib, x) === a);
  return <div className="tv-pickfield">
    <div className="tv-row">
      {value.map((c) => <Chip key={c} lib={lib} item={findAsset(lib, c)} label={c} cast onRemove={() => onChange(value.filter((x) => x !== c))} />)}
      <button type="button" className={'tv-pick-add' + (open ? ' is-active' : '')} aria-expanded={open} onClick={() => setOpen(!open)}>{K.addCast}</button>
      {!value.length && !open ? <small className="tv-muted">{empty || K.noCast}</small> : null}
    </div>
    {open ? <PickPanel lib={lib} first={[...value, ...used]} on={has} hide={(a) => taken.includes(a.name)} newText={K.newCast} onClose={() => setOpen(false)}
      onToggle={(a) => onChange(has(a) ? value.filter((x) => findAsset(lib, x) !== a) : [...value, a.name])}
      onNew={(n) => { const c = clean(n); if (c && !value.includes(c)) onChange([...value, c]); }} /> : null}
  </div>;
}

export const isMedia = (x: ShotAsset) => x.state === 'media';
const mediaAsset = (name: string): ShotAsset => ({ name, label: name, state: 'media' });
/** 挂上几个外部素材；已经挂着的不重复 */
export const withMedia = (list: ShotAsset[], names: string[]) => [...list, ...names.filter((n) => !list.some((x) => isMedia(x) && x.name === n)).map(mediaAsset)];

/** 本集的外部素材：点一下挂到这个镜头，再点取下；也可以在这里导入 */
function MediaPick({ m, value, onToggle, onFiles, onClose }: { m: EpisodeMedia; value: ShotAsset[]; onToggle: (name: string) => void; onFiles: (files: File[]) => void; onClose: () => void }) {
  const P = usePT();
  const K = P.pick, M = P.media;
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const all = m.list?.items || [];
  const low = q.trim().toLowerCase();
  const list = all.filter((x) => !low || [x.label, x.name, x.note].some((t) => t.toLowerCase().includes(low)));
  return <div className="tv-pick" ref={box} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
    <div className="tv-row">
      <MediaImport m={m} primary onFiles={onFiles} />
      {all.length > 8 ? <input className="tv-grow" placeholder={K.mediaSearch} aria-label={K.mediaSearch} value={q} onChange={(e) => setQ(e.target.value)} /> : <small className="tv-muted tv-grow">{K.mediaDrop}</small>}
      <button type="button" className="tv-link" onClick={onClose}>{K.done}</button>
    </div>
    <MediaProgress m={m} />
    {list.length ? <div className="tv-pick-grid is-media">{list.map((x) => { const on = value.some((v) => isMedia(v) && v.name === x.name); return <button type="button" key={x.name} aria-pressed={on} title={x.note || x.name} className={on ? 'is-on' : ''} onClick={() => onToggle(x.name)}>
      <MediaThumb item={x} /><span>{x.label}</span><small>{M.kind[x.kind]}</small>
    </button>; })}</div> : m.list ? <small className="tv-muted">{all.length ? K.mediaNone : M.empty}</small> : null}
    <small className="tv-muted">{K.mediaHint}</small>
  </div>;
}

/** 道具和其他素材：建模素材，加上本集的外部素材 */
export function PropField({ lib, value, onChange, taken = [], media: m, onImport, onOpenMedia }: {
  lib: LibItem[]; value: ShotAsset[]; onChange: (v: ShotAsset[]) => void; /** 已经当角色用了的 */ taken?: string[];
  media: EpisodeMedia; /** 导入文件并挂到这个镜头 */ onImport: (files: File[]) => void; /** 看外部素材的详情、写备注 */ onOpenMedia: (name: string) => void;
}) {
  const P = usePT();
  const K = P.pick;
  const [panel, setPanel] = useState<'' | 'lib' | 'media'>('');
  const open = panel === 'lib';
  // 重新打开时，上次导入的提示就不再显示
  const flip = (k: 'lib' | 'media') => { if (!m.up) m.setMsg(null); setPanel((x) => (x === k ? '' : k)); };
  const setOpen = (v: boolean) => setPanel(v ? 'lib' : '');
  const add = (files: File[]) => { setPanel('media'); onImport(files); };
  const drop = useFileDrop(add);
  const dropMedia = (name: string) => onChange(value.filter((y) => !(isMedia(y) && y.name === name)));
  const itemOf = (x: ShotAsset) => isMedia(x) ? undefined : findAsset(lib, x.name) || findAsset(lib, x.label);
  const has = (a: LibItem) => value.some((x) => itemOf(x) === a);
  return <div className={'tv-pickfield' + (drop.drag ? ' is-drag' : '')} {...drop.props}>
    <div className="tv-row">
      {value.map((x) => {
        if (!isMedia(x)) return <Chip key={x.name} lib={lib} item={itemOf(x)} label={x.label} onRemove={() => onChange(value.filter((y) => isMedia(y) || y.name !== x.name))} />;
        const f = m.list?.items.find((i) => i.name === x.name), gone = !!m.list && !f && !m.up, label = f?.label || x.name;
        return <span key={'media/' + x.name} className={'tv-sb-asset is-media' + (gone ? ' is-new' : '')}>
          <MediaThumb item={f} />{f ? <button type="button" className="tv-link tv-media-open" title={f.note || K.mediaOpen} onClick={() => onOpenMedia(x.name)}>{label}</button> : label}
          {gone ? <small title={K.mediaGoneHint}>{K.mediaGone}</small> : null}
          <button type="button" className="tv-link" title={P.sb.remove} aria-label={P.sb.remove + ' ' + label} onClick={() => dropMedia(x.name)}>×</button>
        </span>;
      })}
      <button type="button" className={'tv-pick-add' + (open ? ' is-active' : '')} aria-expanded={open} onClick={() => flip('lib')}>{K.addProp}</button>
      <button type="button" className={'tv-pick-add' + (panel === 'media' ? ' is-active' : '')} aria-expanded={panel === 'media'} onClick={() => flip('media')}>{K.addMedia}</button>
      {!value.length && !panel ? <small className="tv-muted">{K.noProp}</small> : null}
    </div>
    {panel === 'media' ? <MediaPick m={m} value={value} onFiles={add} onClose={() => setPanel('')}
      onToggle={(n) => { if (value.some((v) => isMedia(v) && v.name === n)) dropMedia(n); else onChange(withMedia(value, [n])); }} /> : null}
    {open ? <PickPanel lib={lib} first={value.map((x) => x.name)} on={has} hide={(a) => taken.some((c) => findAsset(lib, c) === a)} newText={K.newProp} onClose={() => setOpen(false)}
      onToggle={(a) => onChange(has(a) ? value.filter((x) => itemOf(x) !== a) : [...value, { name: a.name, label: a.label, state: 'library' }])}
      onNew={(n) => { const c = clean(n); if (c && !value.some((x) => !isMedia(x) && (x.name === c || x.label === c))) onChange([...value, { name: c, label: c, state: 'new' }]); }} /> : null}
  </div>;
}

/** 新建分集时沿用哪一集的设置 */
export function LikeSelect({ episodes, value, onChange }: { episodes: { id: string; title: string }[]; value: string; onChange: (v: string) => void }) {
  const K = usePT().pick;
  return episodes.length ? <label title={K.likeHint}>{K.like}<select value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{K.likeNone}</option>{episodes.map((e) => <option key={e.id} value={e.id}>{e.title} · {e.id}</option>)}
  </select></label> : null;
}

/** 给 AI 的话里用：角色、时长、观众没填时说清楚由 AI 定 */
export function useBriefText(lib: LibItem[], media?: EpisodeMedia['list']) {
  const P = usePT();
  const K = P.pick;
  const file = (x: ShotAsset) => { const f = media?.items.find((i) => i.name === x.name); return f ? fmt(f.note ? K.aiMediaNote : K.aiMedia, { label: f.label, kind: P.media.kind[f.kind], path: f.path, note: f.note.replace(/\s+/g, ' ') }) : fmt(K.aiMediaGone, { label: x.name }); };
  const item = (label: string, name: string, isNew: boolean) => label + (isNew ? (name !== label ? K.aiNewNamed : K.aiNew) : name !== label ? K.aiName : '');
  const cast = (list: string[]) => list.map((c) => { const a = findAsset(lib, c); return fmt(item(a?.label || c, a?.name || c, !a && lib.length > 0), { name: a?.name || c }); }).join(K.sep);
  return {
    cast: (list: string[]) => cast(list) || K.aiCast,
    shotCast: (list: string[]) => cast(list) || K.aiNoCast,
    props: (list: ShotAsset[]) => list.map((x) => { if (isMedia(x)) return file(x); const a = findAsset(lib, x.name) || findAsset(lib, x.label); return fmt(item(a?.label || x.label, a?.name || x.name, !a && x.state === 'new'), { name: a?.name || x.name }); }).join(K.sep) || '—',
    minutes: (n: number) => (n ? fmt(K.aiMinutes, { n }) : K.aiLength),
    audience: (s: string) => s.trim() || K.aiAudience
  };
}
