// 工作台各页面共用：语言、错误文本、任务轮询。
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../localization/LanguageProvider';
import { api, VideoApiError, type Job } from './api';
import { DICTS, type T } from './i18n';
import { PAGE_DICTS, type PT } from './i18n-pages';

export const errText = (e: unknown) => e instanceof VideoApiError ? e.message + (e.detail?.errors ? '\n· ' + e.detail.errors.join('\n· ') : '') : String((e as Error)?.message || e);

export function useT(): T {
  const { language } = useLanguage();
  return DICTS[language === 'zh' ? 'zh' : 'en'];
}
export function usePT(): PT {
  const { language } = useLanguage();
  return PAGE_DICTS[language === 'zh' ? 'zh' : 'en'];
}

/** 下一个集数（片头上的数字）：没用过的最小正整数，和后端的规则一样 */
export function nextEpNumber(episodes: { episode: number | null }[]) {
  const used = new Set(episodes.map((e) => e.episode));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/** 轮询一个任务直到结束（peer：任务在哪个服务上） */
export function useJob(onDone: (job: Job) => void) {
  const [job, setJob] = useState<Job | null>(null);
  const peer = useRef<string | undefined>(undefined);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!job || job.state !== 'running') return;
    const timer = setTimeout(async () => {
      try {
        const next = await api.job(job.id, peer.current);
        setJob(next);
        if (next.state !== 'running') done.current(next);
      } catch { setJob({ ...job }); }
    }, 1500);
    return () => clearTimeout(timer);
  }, [job]);
  return {
    job,
    peer: () => peer.current,
    track: (j: Job, p?: string) => { peer.current = p; setJob(j); if (j.state !== 'running') done.current(j); },
    clear: () => setJob(null)
  };
}

export const secs = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
