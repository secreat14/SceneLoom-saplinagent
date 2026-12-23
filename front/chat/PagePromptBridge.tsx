// 在对话面板内监听页面指令（见 page-prompt.ts）：空闲时填入或发送；正忙或不可发送时不覆盖草稿，回报原因。
import { useEffect, useRef } from 'react';
import type { ComposerRuntime } from '@assistant-ui/react';
import { PAGE_PROMPT_EVENT, replyPagePrompt, type PagePrompt } from './page-prompt';

export function PagePromptBridge({ composer, running, sendDisabled }: { composer: ComposerRuntime; running: boolean; sendDisabled: boolean }) {
  const state = useRef({ running, sendDisabled });
  state.current = { running, sendDisabled };
  useEffect(() => {
    function onPrompt(event: Event) {
      const p = (event as CustomEvent<PagePrompt>).detail;
      if (!p?.id || typeof p.text !== 'string') return;
      if (state.current.running) { replyPagePrompt({ id: p.id, status: 'busy', reason: 'running' }); return; }
      const current = composer.getState();
      if (current.text.trim() && current.text !== p.text) { replyPagePrompt({ id: p.id, status: 'busy', reason: 'draft' }); return; }
      composer.setText(p.text);
      if (p.mode === 'send' && !state.current.sendDisabled) {
        composer.send();
        replyPagePrompt({ id: p.id, status: 'sent' });
      } else replyPagePrompt({ id: p.id, status: 'drafted', reason: p.mode === 'send' ? 'send-disabled' : undefined });
    }
    window.addEventListener(PAGE_PROMPT_EVENT, onPrompt);
    return () => window.removeEventListener(PAGE_PROMPT_EVENT, onPrompt);
  }, [composer]);
  return null;
}
