// 页面上的 AI 按钮：先给用户看将要发给右侧对话的内容，再选择“填入对话”或“直接发送”。
import { useState } from 'react';
import { sendPagePrompt, type PagePromptMode } from '../../chat/page-prompt';
import { usePT } from './shared';

export function PromptBox({ text, onClose }: { text: string; onClose: () => void }) {
  const P = usePT().sb.prompt;
  const [value, setValue] = useState(text);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (mode: PagePromptMode) => {
    setBusy(true);
    const r = await sendPagePrompt(value, mode);
    setBusy(false);
    setStatus({ ok: r.status === 'sent' || r.status === 'drafted', msg: P[r.status] });
  };
  return <div className="tv-prompt">
    <div className="tv-row tv-between"><b>{P.title}</b><button type="button" className="tv-link" onClick={onClose}>{P.close}</button></div>
    <textarea rows={Math.min(14, value.split('\n').length + 1)} value={value} onChange={(e) => { setValue(e.target.value); setStatus(null); }} />
    <div className="tv-row">
      <button type="button" className="is-primary" disabled={busy || !value.trim()} onClick={() => go('draft')}>{P.draft}</button>
      <button type="button" disabled={busy || !value.trim()} onClick={() => go('send')}>{P.send}</button>
      {status ? <span className={status.ok ? 'tv-ok' : 'tv-warn'}>{status.msg}</span> : null}
    </div>
  </div>;
}
