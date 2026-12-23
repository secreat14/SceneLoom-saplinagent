// 风格库页：查看、复制、修改、删除风格（调色板、灯光、字体、字幕），并用缩略图预览效果。
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type StyleDef, type StyleSummary, type StyleValues, type AssetCatalog } from './api';
import { errText, useJob, usePT, useT } from './shared';
import { SaveTag, useAutosave } from './autosave';

const toHex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : '#000000');

export function StylesView() {
  const P = usePT();
  const [list, setList] = useState<StyleSummary[]>([]);
  const [keys, setKeys] = useState<string[]>([]);
  const [sel, setSel] = useState('');
  const [used, setUsed] = useState<Record<string, string[]>>({});
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const [r, o] = await Promise.all([api.styles(), api.overview().catch(() => null)]);
      setList(r.styles); setKeys(r.paletteKeys); setSel((s) => s || r.defaultId);
      const u: Record<string, string[]> = {};
      for (const e of o?.episodes || []) (u[e.style] ||= []).push(e.id);
      setUsed(u);
    } catch (e) { setErr(errText(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <div className="tv-layout">
    <aside className="tv-list">
      <div className="tv-list-head"><h2>{P.stylesTitle}</h2></div>
      {err ? <pre className="tv-error">{err}</pre> : null}
      <ul>{list.map((s) => <li key={s.id}><button type="button" className={s.id === sel ? 'is-active' : ''} onClick={() => setSel(s.id)}>
        <b>{s.name}</b>
        <span className="tv-swatch">{s.swatch.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
        <small>{s.id} · {s.builtin ? P.builtin : P.custom}{used[s.id]?.length ? ' · ' + used[s.id].length : ''}</small>
      </button></li>)}</ul>
    </aside>
    <div className="tv-main">{sel ? <StyleEditor key={sel} id={sel} keys={keys} usedBy={used[sel] || []} onChanged={load} onSelect={(id) => { setSel(id); void load(); }} /> : null}</div>
  </div>;
}

const bodyOf = (def: StyleDef, val: StyleValues) => JSON.stringify({ name: def.name, description: def.description || '', base: def.base, ...val });

function StyleEditor({ id, keys, usedBy, onChanged, onSelect }: { id: string; keys: string[]; usedBy: string[]; onChanged: () => void; onSelect: (id: string) => void }) {
  const P = usePT(); const t = useT();
  const [def, setDef] = useState<StyleDef | null>(null);
  const [val, setVal] = useState<StyleValues | null>(null);
  /** 已保存的内容；first 是打开时的，撤销用 */
  const [base, setBase] = useState('');
  const first = useRef<{ def: StyleDef; val: StyleValues } | null>(null);
  const [err, setErr] = useState('');
  const [dup, setDup] = useState({ id: '', name: '' });
  const [thumbs, setThumbs] = useState<AssetCatalog | null>(null);
  const [bust, setBust] = useState(0);
  const load = useCallback(async () => {
    try {
      const r = await api.style(id);
      first.current = { def: r.style, val: r.resolved };
      setDef(r.style); setVal(r.resolved); setBase(bodyOf(r.style, r.resolved)); setThumbs(await api.assets(id).catch(() => null));
    } catch (e) { setErr(errText(e)); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const job = useJob((j) => { if (j.state !== 'done') setErr(j.error?.message || j.state); setBust(Date.now()); void api.assets(id).then(setThumbs).catch(() => {}); });
  const body = def && val ? bodyOf(def, val) : '';
  const dirty = !!def && !def.builtin && body !== base;
  const auto = useAutosave({ stamp: body, dirty, hold: def && !def.name.trim() ? P.auto.needName : '', save: async () => { await api.saveStyle(id, JSON.parse(body)); setBase(body); onChanged(); } });
  if (!def || !val) return err ? <pre className="tv-error">{err}</pre> : <p className="tv-muted">…</p>;
  const ro = !!def.builtin;
  const edit = (fn: (v: StyleValues) => StyleValues) => { setVal(fn(structuredClone(val))); };
  const color = (label: string, value: unknown, on: (c: string) => void) => <label className="tv-color" key={label}>
    <input type="color" disabled={ro} value={toHex(value)} onChange={(e) => on(e.target.value)} /><span>{label}</span><code>{toHex(value)}</code>
  </label>;
  const range = (label: string, value: number | undefined, min: number, max: number, step: number, on: (n: number) => void) => <label key={label}>
    {label} {value ?? '—'}<input type="range" disabled={ro} min={min} max={max} step={step} value={value ?? min} onChange={(e) => on(+e.target.value)} />
  </label>;
  const running = job.job?.state === 'running';

  return <div className="tv-stack">
    <div className="tv-panel-head">
      <div>
        {ro ? <h2>{def.name}</h2> : <input className="tv-title-input" value={def.name} maxLength={40} onChange={(e) => { setDef({ ...def, name: e.target.value }); }} />}
        <small className="tv-muted">{id} · {ro ? P.builtin : P.custom}{def.base ? ' · base ' + def.base : ''}</small>
      </div>
      <div className="tv-row">
        {!ro ? <SaveTag a={auto} /> : null}
        {!ro && first.current && body !== bodyOf(first.current.def, first.current.val) ? <button type="button" title={P.auto.undoHint} onClick={() => { setDef(first.current!.def); setVal(first.current!.val); }}>{P.auto.undo}</button> : null}
        {!ro ? <button type="button" className="is-danger" disabled={usedBy.length > 0} title={usedBy.join(', ')} onClick={async () => {
          if (!window.confirm(P.confirmDelete)) return; try { await api.deleteStyle(id); auto.cancel(); onSelect('classroom-warm'); } catch (e) { setErr(errText(e)); }
        }}>{P.deleteStyle}</button> : null}
      </div>
    </div>
    {err ? <pre className="tv-error">{err}</pre> : null}
    {ro ? <p className="tv-muted">{P.readonly}</p> : <label>{P.description}<input value={def.description || ''} maxLength={200} onChange={(e) => { setDef({ ...def, description: e.target.value }); }} /></label>}
    {ro && def.description ? <p>{def.description}</p> : null}
    {usedBy.length ? <p className="tv-muted">{P.usedBy}: {usedBy.join(', ')}</p> : null}
    <p className="tv-muted">{P.styleHint}</p>

    <form className="tv-row tv-card" onSubmit={async (ev) => {
      ev.preventDefault(); setErr('');
      try { const why = await auto.flush(); if (why) { setErr(why); return; } await api.duplicateStyle(id, dup); const nid = dup.id; setDup({ id: '', name: '' }); onSelect(nid); } catch (e) { setErr(errText(e)); }
    }}>
      <input required pattern="[a-z][a-z0-9\-]{1,39}" placeholder={P.newId} value={dup.id} onChange={(e) => setDup({ ...dup, id: e.target.value })} />
      <input placeholder={P.newName} maxLength={40} value={dup.name} onChange={(e) => setDup({ ...dup, name: e.target.value })} />
      <button type="submit">{P.duplicate}</button>
    </form>

    <section className="tv-card"><h3>{P.palette}</h3>
      <div className="tv-colors">{keys.map((k) => color(k, val.palette[k], (c) => edit((v) => { v.palette[k] = c; return v; })))}</div>
    </section>
    <section className="tv-card"><h3>{P.light}</h3>
      <div className="tv-colors">
        {color(P.sky, val.light.hemi?.sky, (c) => edit((v) => { v.light.hemi = { ...v.light.hemi, sky: c }; return v; }))}
        {color(P.ground, val.light.hemi?.ground, (c) => edit((v) => { v.light.hemi = { ...v.light.hemi, ground: c }; return v; }))}
        {color(P.keyLight, val.light.key?.color, (c) => edit((v) => { v.light.key = { ...v.light.key, color: c }; return v; }))}
        {color(P.fillLight, val.light.fill?.color, (c) => edit((v) => { v.light.fill = { ...v.light.fill, color: c }; return v; }))}
      </div>
      <div className="tv-edit-settings">
        {range(P.sky + ' ' + P.intensity, val.light.hemi?.intensity, 0, 5, 0.05, (n) => edit((v) => { v.light.hemi = { ...v.light.hemi, intensity: n }; return v; }))}
        {range(P.keyLight + ' ' + P.intensity, val.light.key?.intensity, 0, 5, 0.05, (n) => edit((v) => { v.light.key = { ...v.light.key, intensity: n }; return v; }))}
        {range(P.fillLight + ' ' + P.intensity, val.light.fill?.intensity, 0, 5, 0.05, (n) => edit((v) => { v.light.fill = { ...v.light.fill, intensity: n }; return v; }))}
      </div>
    </section>
    <section className="tv-card"><h3>{P.font} · {P.subtitle}</h3>
      <label>{P.family}<input disabled={ro} value={val.font.family || ''} maxLength={300} onChange={(e) => edit((v) => { v.font.family = e.target.value; return v; })} /></label>
      <div className="tv-colors">
        {color(P.primary, val.subtitle.primary, (c) => edit((v) => { v.subtitle.primary = c; return v; }))}
        {color(P.outline, val.subtitle.outline, (c) => edit((v) => { v.subtitle.outline = c; return v; }))}
      </div>
      <div className="tv-edit-settings">
        {range(P.size, val.subtitle.size, 24, 120, 1, (n) => edit((v) => { v.subtitle.size = n; return v; }))}
        {range(P.outlineWidth, val.subtitle.outlineWidth, 0, 12, 0.5, (n) => edit((v) => { v.subtitle.outlineWidth = n; return v; }))}
      </div>
      <p className="tv-sub-sample" style={{ fontFamily: val.font.family, color: val.subtitle.primary, WebkitTextStroke: (val.subtitle.outlineWidth || 0) / 3 + 'px ' + val.subtitle.outline, background: val.palette.bgBottom || '#333' }}>字幕示例 Subtitle sample</p>
    </section>
    <section className="tv-card">
      <div className="tv-panel-head"><h3>{P.preview2}</h3>
        <button type="button" disabled={running} title={P.previewHint} onClick={async () => { setErr(''); try { const why = await auto.flush(); if (why) { setErr(why); return; } job.track(await api.thumbnails(id), 'video-library'); } catch (e) { setErr(errText(e)); } }}>{running ? t.running : P.makeThumbs}</button>
      </div>
      <div className="tv-asset-grid is-small">{thumbs?.assets.filter((a) => thumbs.thumbs.items[a.name]).map((a) => <figure key={a.name} className="tv-asset">
        <img alt={a.label} src={api.libraryFile(thumbs.thumbs.items[a.name].file) + '?v=' + thumbs.thumbs.items[a.name].sha256.slice(0, 8) + bust} /><figcaption><b>{a.label}</b></figcaption>
      </figure>)}</div>
    </section>
  </div>;
}
