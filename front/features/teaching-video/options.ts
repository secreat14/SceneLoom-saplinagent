// 输入框的候选项（2026-12-21，TASK-20261221-004）：来自已有分集里用过的角色、机位、观众、音色和系列名称，页面不写死可选项。
import { useEffect, useState } from 'react';
import { api, type StudioOptions } from './api';

const EMPTY: StudioOptions = { cast: [], cameras: [], audiences: [], voices: [], series: [] };
let cache = EMPTY, at = 0;
const heard = new Set<(o: StudioOptions) => void>();

export function refreshOptions() {
  at = Date.now();
  return api.options().then((o) => { cache = o; heard.forEach((f) => f(o)); }).catch(() => { at = 0; });
}
export function useOptions(): StudioOptions {
  const [o, setO] = useState(cache);
  useEffect(() => {
    heard.add(setO);
    if (Date.now() - at > 5000) void refreshOptions(); else setO(cache);
    return () => { heard.delete(setO); };
  }, []);
  return o;
}
