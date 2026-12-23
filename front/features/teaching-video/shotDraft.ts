// 镜头编辑的草稿（2026-12-21，TASK-20261221-003）：只存改过的字段；存好或别处改了之后，把没在改的内容跟上。
import { inOrder } from './autosave';
import type { Shot, ShotPatch, Storyboard } from './storyboard';
import { storyboardSource as source } from './storyboard-source';

const FIELDS = ['visual', 'camera', 'cast', 'assets'] as const;
const TEXT = ['tts', 'sub', 'sub2'] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 草稿里改过、可以存的内容；没有就是 null。空台词和空名称不存 */
export function diffShot(d: Shot, server: Shot): ShotPatch | null {
  const p: ShotPatch = {};
  if (d.title.trim() && d.title.trim() !== server.title.trim()) p.title = d.title.trim();
  for (const k of FIELDS) if (!same(d[k], server[k])) Object.assign(p, { [k]: d[k] });
  const lines = d.lines.filter((l) => {
    const s = server.lines.find((x) => x.id === l.id);
    return s && l.tts.trim() && TEXT.some((k) => (l[k] || '') !== (s[k] || ''));
  }).map((l) => ({ id: l.id, tts: l.tts, sub: l.sub, sub2: l.sub2 || '' }));
  if (lines.length) p.lines = lines;
  return Object.keys(p).length ? p : null;
}

export function applyPatch(s: Shot, p: ShotPatch): Shot {
  const { lines, ...rest } = p;
  return { ...s, ...rest, lines: s.lines.map((l) => ({ ...l, ...lines?.find((x) => x.id === l.id) })) };
}

/** cur 是正在编辑的内容，prev 是它原来依据的版本，next 是新版本：没改过的字段跟上 next，改过的保留 */
export function rebaseShot(cur: Shot, prev: Shot, next: Shot): Shot {
  const out: Shot = { ...next, title: cur.title.trim() === next.title.trim() || !same(cur.title.trim(), prev.title.trim()) ? cur.title : next.title };
  for (const k of FIELDS) if (!same(cur[k], prev[k])) Object.assign(out, { [k]: cur[k] });
  out.lines = next.lines.map((n) => {
    const c = cur.lines.find((x) => x.id === n.id), p = prev.lines.find((x) => x.id === n.id);
    if (!c || !p) return n;
    return { ...n, ...Object.fromEntries(TEXT.map((k) => [k, (c[k] || '') === (p[k] || '') ? n[k] : c[k]])) };
  });
  return out;
}

/** 撤销的起点：自己改过的字段停在原来的值，其余跟上 */
export function keepOrigin(origin: Shot, prev: Shot, next: Shot, mine: ShotPatch | null): Shot {
  const out = rebaseShot(origin, prev, next);
  if (!mine) return out;
  const { lines, ...rest } = mine;
  for (const k of Object.keys(rest) as (keyof typeof rest)[]) Object.assign(out, { [k]: origin[k] });
  out.lines = out.lines.map((l) => { const o = lines?.some((x) => x.id === l.id) && origin.lines.find((x) => x.id === l.id); return o ? { ...l, tts: o.tts, sub: o.sub, sub2: o.sub2 } : l; });
  return out;
}

/** 可以编辑的内容是否一样 */
export const sameContent = (a: Shot, b: Shot) => a.title.trim() === b.title.trim() && FIELDS.every((k) => same(a[k], b[k]))
  && same(a.lines.map((l) => TEXT.map((k) => l[k] || '')), b.lines.map((l) => TEXT.map((k) => l[k] || '')));

// ---------- 渲染时改了又切走的镜头：渲染结束后补存 ----------
const later = new Map<string, ShotPatch>();
const heard = new Set<(b: Storyboard) => void>();
let timer = 0;
const key = (ep: string, shot: string) => ep + '/' + shot;
/** 补存成功后通知页面换上新分镜 */
export function onLaterSaved(fn: (b: Storyboard) => void) { heard.add(fn); return () => { heard.delete(fn); }; }
export function takeLater(ep: string, shot: string) { const p = later.get(key(ep, shot)); later.delete(key(ep, shot)); return p || null; }
export function saveLater(ep: string, shot: string, p: ShotPatch) {
  later.set(key(ep, shot), p);
  if (!timer) timer = window.setInterval(() => { void drain(); }, 3000);
}
async function drain() {
  for (const [k, p] of [...later]) {
    const [ep, shot] = k.split('/');
    later.delete(k);
    try { const b = await inOrder(() => source.saveShot(ep, shot, p)); for (const fn of heard) fn(b); }
    // 还在渲染或连不上：下次再试；镜头已经没有了、内容不合规就不再存
    catch (e) { const c = (e as { code?: string }).code || ''; if (!later.has(k) && (!c || c === 'STORYBOARD_BUSY' || /^HTTP_5|^PEER_/.test(c))) later.set(k, p); }
  }
  if (!later.size) { clearInterval(timer); timer = 0; }
}
window.addEventListener('beforeunload', (e) => { if (later.size) e.preventDefault(); });
