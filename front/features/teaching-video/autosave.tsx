// 自动保存（2026-12-21，TASK-20261221-003）：停手不到一秒就保存，切走、关页面前补存，失败会显示原因并重试。
import { useCallback, useEffect, useRef, useState } from 'react';
import { VideoApiError } from './api';
import { errText, usePT } from './shared';

const DELAY = 800;
const RETRY = 4000;

/** 输入法正在选字：这时框里是拼音，先不存 */
let composing = false;
document.addEventListener('compositionstart', () => { composing = true; });
document.addEventListener('compositionend', () => { composing = false; });

let queue: Promise<unknown> = Promise.resolve();
/** 写分镜的请求一个接一个执行，后发的不会先到 */
export function inOrder<T>(fn: () => Promise<T>): Promise<T> {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
}
/** 等前面的保存都结束再读，免得读到旧内容 */
export const settled = () => queue.then(() => {});

interface Live { flush: () => Promise<string>; waiting: () => boolean }
const live = new Set<Live>();
/** 把页面上还没存的修改都存掉。返回没存成的原因，全存好了返回空字符串 */
export async function flushAll(): Promise<string> {
  return (await Promise.all([...live].map((x) => x.flush()))).find(Boolean) || '';
}
window.addEventListener('beforeunload', (e) => { if ([...live].some((x) => x.waiting())) { void flushAll(); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flushAll(); });

/** 过一会儿再试就可能成功：连不上、服务出错、正在渲染 */
const transient = (e: unknown) => !(e instanceof VideoApiError) || e.code === 'STORYBOARD_BUSY' || e.code === 'EPISODE_BUSY' || /^HTTP_5|^PEER_|UNAVAILABLE|UNREACHABLE/.test(e.code);

export interface Autosave {
  state: 'idle' | 'saving' | 'saved' | 'held' | 'error';
  /** 没存成的原因 */
  text: string;
  /** 马上保存；返回没存成的原因，存好了返回空字符串 */
  flush: () => Promise<string>;
  retry: () => void;
  /** 这一项要被删掉了：不再保存 */
  cancel: () => void;
}

/**
 * stamp：现在的内容，变了就重新计时；dirty：和已保存的不一样。
 * hold：有值时先不存，并显示这个原因（正在渲染、内容不完整）。
 * note：有一部分内容不完整、没法存（其余照常保存）；flush 会把它当作没存全的原因返回。
 * manual：不按时间存，只在调用 flush、切走或关页面时存。
 */
export function useAutosave({ stamp, dirty, hold = '', note = '', manual = false, save }: { stamp: string; dirty: boolean; hold?: string; note?: string; manual?: boolean; save: () => Promise<unknown> }): Autosave {
  const cur = useRef({ stamp, dirty, hold, note, save });
  cur.current = { stamp, dirty, hold, note, save };
  const [phase, setPhase] = useState<{ k: 'idle' | 'saving' | 'saved' | 'error'; text: string }>({ k: 'idle', text: '' });
  const [again, setAgain] = useState(0);
  const inflight = useRef<Promise<string> | null>(null);
  const failed = useRef<string | null>(null);
  /** 存过的内容：服务器规整后和框里不完全一样时，也算存好了 */
  const done = useRef<string | null>(null);
  if (!dirty) done.current = null;
  const open = dirty && done.current !== stamp;
  const gone = useRef(false), dead = useRef(false), tries = useRef(0);

  const flush = useCallback(async (): Promise<string> => {
    while (inflight.current) await inflight.current;
    const c = cur.current;
    if (dead.current) return '';
    if (!c.dirty || done.current === c.stamp) return c.note;
    if (c.hold) return c.hold;
    const p = (async () => {
      setPhase({ k: 'saving', text: '' });
      try { await c.save(); failed.current = null; done.current = c.stamp; tries.current = 0; setPhase({ k: 'saved', text: '' }); return c.note; }
      catch (e) {
        const text = errText(e);
        failed.current = c.stamp;
        setPhase({ k: 'error', text });
        // 页面还在：重新计时；已经切走：在后台补存几次
        if (transient(e) && !dead.current) setTimeout(() => { failed.current = null; if (!gone.current) setAgain((n) => n + 1); else if (++tries.current <= 15) void flush(); }, RETRY);
        return text;
      }
    })();
    inflight.current = p;
    try { return await p; } finally { inflight.current = null; }
  }, []);

  useEffect(() => {
    if (manual || !open || hold || failed.current === stamp) return;
    let t = 0;
    const tick = () => { if (composing) t = window.setTimeout(tick, 300); else void flush(); };
    t = window.setTimeout(tick, DELAY);
    return () => clearTimeout(t);
  }, [stamp, open, hold, manual, again]);

  useEffect(() => {
    gone.current = false;
    const me: Live = { flush, waiting: () => !dead.current && (!!inflight.current || (cur.current.dirty && done.current !== cur.current.stamp && !cur.current.hold)) };
    live.add(me);
    return () => { gone.current = true; live.delete(me); void flush(); };
  }, []);

  const state = hold && open ? 'held' : phase.k === 'error' && open ? 'error' : phase.k === 'saving' || (open && !manual) ? 'saving' : phase.k === 'saved' && !open ? 'saved' : 'idle';
  return {
    state, text: state === 'held' ? hold : state === 'error' ? phase.text : '', flush,
    retry: () => { failed.current = null; void flush(); },
    cancel: () => { dead.current = true; }
  };
}

/** 保存状态：正在保存、已自动保存、没保存的原因 */
export function SaveTag({ a, note, saved }: { a: Autosave; note?: string; saved?: string }) {
  const A = usePT().auto;
  const bad = a.state === 'held' || a.state === 'error' || !!note;
  return <span role="status" className={'tv-savetag ' + (bad ? 'tv-warn-text' : a.state === 'saved' ? 'tv-ok' : 'tv-muted')}>
    {a.state === 'error' ? <>{A.failed}{a.text.split('\n')[0]} <button type="button" className="tv-link" onClick={a.retry}>{A.retry}</button></>
      : a.state === 'held' ? a.text : note || (a.state === 'saving' ? A.saving : a.state === 'saved' ? saved || A.saved : A.idle)}
  </span>;
}

/** 首尾空白不算改动：服务器会去掉，正在打字时不能把刚输入的空格吃掉 */
const norm = (v: unknown) => JSON.stringify(typeof v === 'string' ? v.trim() : v ?? null);
const same = (a: unknown, b: unknown) => norm(a) === norm(b);
const sameAll = <T extends object>(a: T, b: T) => (Object.keys(b) as (keyof T)[]).every((k) => same(a[k], b[k]));
/**
 * 表单草稿：已保存的值变了（保存回来、AI 在别处改了）就跟上，自己正在改的项保留。
 * 保存成功后调用 ack(存出去的值)，这些项以服务器存下的为准。undo 回到打开时的内容。
 */
export function useDraft<T extends object>(server: T) {
  const [d, setD] = useState<T>(server);
  const base = useRef(server), sent = useRef<Partial<T> | null>(null), first = useRef(server);
  const key = JSON.stringify(server);
  useEffect(() => {
    const prev = { ...base.current, ...sent.current } as T;
    const mine = !!sent.current;
    sent.current = null;
    const follow = (c: T) => Object.fromEntries((Object.keys(server) as (keyof T)[]).map((k) => [k, same(c[k], prev[k]) && !same(c[k], server[k]) ? server[k] : c[k]])) as T;
    // 别处改的：撤销的起点也跟上；自己存的：起点不动，才能撤销
    if (!mine) first.current = follow(first.current);
    base.current = server;
    setD(follow);
  }, [key]);
  return { d, setD, dirty: !sameAll(d, server), ack: (v: Partial<T>) => { sent.current = v; }, changed: !sameAll(d, first.current), undo: () => setD(first.current) };
}

/** 就地改名：回车或点别处就保存，Esc 取消 */
export function NameInput({ value, max, label, disabled, onSave, onCancel }: { value: string; max: number; label: string; disabled?: boolean; onSave: (v: string) => Promise<boolean | void>; onCancel: () => void }) {
  const A = usePT().auto;
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const t = v.trim();
    // 没存成（如重名）：留在原处接着改
    if (save && t && t !== value) void onSave(t).then((ok) => { if (ok === false) done.current = false; }); else onCancel();
  };
  return <span className="tv-nameinput">
    <input autoFocus maxLength={max} aria-label={label} disabled={disabled} value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()} onBlur={(e) => { if (document.activeElement !== e.target) finish(true); }}
      onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } }} />
    <small className="tv-muted">{A.nameHint}</small>
  </span>;
}
