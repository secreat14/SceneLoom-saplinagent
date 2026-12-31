// 页面 → AI 对话的指令通道。业务页面（如 ai视频工作台）用 sendPagePrompt 把拼好的指令交给右侧对话：
// 对话面板展开，把指令填入输入框（draft）或直接发送（send），并回报结果。消息在对话里可见，用户可随时停止。
// 不经过任何后端，不改变会话、引擎或权限；对话正忙时不会覆盖用户正在输入的内容。
export const PAGE_PROMPT_EVENT = 'saplingagent:chat-prompt';
export const PAGE_PROMPT_RESULT_EVENT = 'saplingagent:chat-prompt-result';

export type PagePromptMode = 'draft' | 'send';
export type PagePromptStatus = 'sent' | 'drafted' | 'busy' | 'unavailable';
export interface PagePrompt { id: string; text: string; mode: PagePromptMode }
export interface PagePromptResult { id: string; status: PagePromptStatus; reason?: string }

let seq = 0;

/** 把指令交给对话面板；3 秒内没有面板响应则返回 unavailable */
export function sendPagePrompt(text: string, mode: PagePromptMode = 'draft'): Promise<PagePromptResult> {
  const id = 'pp-' + Date.now().toString(36) + '-' + (seq++);
  return new Promise((resolve) => {
    const timer = setTimeout(() => { window.removeEventListener(PAGE_PROMPT_RESULT_EVENT, onResult); resolve({ id, status: 'unavailable', reason: 'no chat panel' }); }, 3000);
    function onResult(event: Event) {
      const detail = (event as CustomEvent<PagePromptResult>).detail;
      if (detail?.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener(PAGE_PROMPT_RESULT_EVENT, onResult);
      resolve(detail);
    }
    window.addEventListener(PAGE_PROMPT_RESULT_EVENT, onResult);
    window.dispatchEvent(new CustomEvent<PagePrompt>(PAGE_PROMPT_EVENT, { detail: { id, text: String(text).slice(0, 20000), mode } }));
  });
}

export function replyPagePrompt(result: PagePromptResult) {
  window.dispatchEvent(new CustomEvent<PagePromptResult>(PAGE_PROMPT_RESULT_EVENT, { detail: result }));
}
