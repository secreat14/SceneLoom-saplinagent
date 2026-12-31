// 配音音色选择（2026-12-17，TASK-20261217-001）：02 分镜处理 → 镜头 → 配音里用，代替手填音色 ID。
// 选项：克隆音色（素材库“音色素材”里建的，clone:<编号>）、常用音色（默认音色、内置音色、已有分集用过的 MiniMax 音色，从分集里读，2026-12-21）、
// 现在的设置（不在列表里时）、“其他音色 ID…”（手填）。克隆音色在本机生成、免费；MiniMax 音色按字数扣费（isCloneVoice / CostTag，2026-12-17 TASK-20261217-003）。
import { useEffect, useState } from 'react';
import { api, type CloneProfile, type VoiceDefault } from './api';
import { fmt } from './i18n';
import { useOptions } from './options';
import { usePT } from './shared';

const CUSTOM = '__custom';

type Opts = { clones: CloneProfile[]; def: VoiceDefault | null; loaded: boolean };
let cache: Opts | null = null;
let pending: Promise<Opts> | null = null;
const listeners = new Set<(o: Opts) => void>();
/** 克隆音色和默认音色：整个页面共用一份，换默认或新建音色后调用 refreshVoiceOptions() */
export function refreshVoiceOptions(): Promise<Opts> {
  pending = Promise.all([api.cloneProfiles().then((r) => r.profiles).catch(() => [] as CloneProfile[]), api.voiceDefault().catch(() => null)])
    .then(([clones, def]) => { cache = { clones, def, loaded: true }; listeners.forEach((f) => f(cache!)); return cache; })
    .finally(() => { pending = null; });
  return pending;
}
/** 素材库里改了克隆音色或默认音色：丢掉缓存，下次用到时重新取（页面上正在显示的选择框立刻刷新） */
export function invalidateVoiceOptions() {
  cache = null;
  if (listeners.size) void refreshVoiceOptions();
}
export function useVoiceOptions(): Opts {
  const [o, setO] = useState<Opts>(cache || { clones: [], def: null, loaded: false });
  useEffect(() => {
    listeners.add(setO);
    if (!cache && !pending) void refreshVoiceOptions();
    return () => { listeners.delete(setO); };
  }, []);
  return o;
}
/** 音色 ID 的显示名：克隆音色显示它的名字 */
export function voiceName(id: string | null | undefined, o: Opts): string {
  if (!id) return '';
  const c = o.clones.find((x) => x.voiceId === id);
  return c ? c.name : id;
}

/** 克隆音色（clone:<编号>）在本机生成、不扣费；其他音色走 MiniMax、按字数扣费（和 video-voice 的判断一致） */
export const isCloneVoice = (id: string | null | undefined): boolean => !!id && id.startsWith('clone:');
/** 这句实际用的音色：这句自己的 > 说话角色的 > 全集的（和 video-voice 的优先级一致） */
export function lineVoiceId(sb: { voice?: { voice_id?: string } | null; voices?: Record<string, { voice_id?: string }> }, l: { voice_id?: string | null; speaker?: string | null }): string {
  return l.voice_id || (l.speaker && sb.voices?.[l.speaker]?.voice_id) || sb.voice?.voice_id || '';
}
/** 小标签：免费（克隆）/ 扣费（MiniMax） */
export function CostTag({ id }: { id: string | null | undefined }) {
  const V = usePT().vp;
  if (!id) return null;
  const free = isCloneVoice(id);
  return <span className={'tv-tag tv-cost' + (free ? ' is-free' : ' is-paid')} title={free ? V.freeTitle : V.paidTitle}>{free ? V.free : V.paid}</span>;
}

/** lazy：手填的音色 ID 按回车或离开输入框才交出去（用在“选了就生效”的地方，免得每敲一个字就触发一次）；placeholder：没选时显示的提示 */
export function VoicePicker({ value, onChange, inherit, label, disabled, lazy, placeholder }: {
  value: string; onChange: (v: string) => void; inherit?: string | null; label?: string; disabled?: boolean; lazy?: boolean; placeholder?: string;
}) {
  const V = usePT().vp;
  const o = useVoiceOptions();
  const used = useOptions().voices;
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState(value);
  // lazy（选了就生效）：值一变（手填的 ID 已保存，或别处改了）就收起手填框，选择框显示新值
  useEffect(() => { setDraft(value); if (lazy) setCustom(false); }, [value]);
  const commit = () => { if (draft.trim() && draft !== value) onChange(draft.trim()); };
  const def = o.def;
  const common = [...new Set([def?.voice.voice_id, def?.builtin.voice_id, ...used].filter((x): x is string => !!x && !x.startsWith('clone:')))];
  // 还没生成的克隆音色不能配音，不列出来
  const clones = o.clones.filter((c) => c.stage === 'fixed');
  const known = new Set([...clones.map((c) => c.voiceId), ...common]);
  const star = (id: string) => (def?.voice.voice_id === id ? ' ★ ' + V.defaultV : '');
  return <span className="tv-vp">
    <select value={custom ? CUSTOM : value} disabled={disabled} aria-label={label || V.quick} onChange={(e) => {
      const v = e.target.value;
      if (v === CUSTOM) { setCustom(true); return; }
      setCustom(false); onChange(v);
    }}>
      {inherit !== undefined ? <option value="">{fmt(V.inherit, { v: voiceName(inherit, o) || '—' })}</option> : !value ? <option value="" disabled>{placeholder || '—'}</option> : null}
      {value && !known.has(value) ? <optgroup label={V.current}><option value={value}>{voiceName(value, o)}</option></optgroup> : null}
      {clones.length ? <optgroup label={V.clones}>{clones.map((c) => <option key={c.id} value={c.voiceId}>{c.name}{star(c.voiceId)}</option>)}</optgroup> : null}
      <optgroup label={V.common}>{common.map((id) => <option key={id} value={id}>{id}{star(id)}</option>)}</optgroup>
      <option value={CUSTOM}>{V.custom}</option>
    </select>
    {custom ? <input value={lazy ? draft : value} maxLength={100} placeholder={V.customPh} disabled={disabled} autoFocus
      onChange={(e) => (lazy ? setDraft(e.target.value) : onChange(e.target.value))}
      onBlur={lazy ? commit : undefined} onKeyDown={lazy ? (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } } : undefined} /> : null}
  </span>;
}
