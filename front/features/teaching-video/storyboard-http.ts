// 分镜数据源：调用 video-studio 的 /storyboards/* 与 /asset-impact/*（接口见 backend/video-studio/CONTRACT.md）。
// 渲染和合成是后台任务：这里提交后轮询到结束，再读一次分镜。
import { api, VideoApiError, type Job } from './api';
import type { Storyboard, StoryboardSource } from './storyboard';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(job: Job, onTick?: (j: Job) => void): Promise<Job> {
  let j = job;
  while (j.state === 'running') {
    await sleep(1500);
    j = await api.job(j.id);
    onTick?.(j);
  }
  if (j.state !== 'done') throw new VideoApiError(j.error?.code || 'JOB_' + j.state.toUpperCase(), j.error?.message || j.state);
  return j;
}

export const httpSource: StoryboardSource = {
  load: (ep) => api.storyboard(ep) as Promise<Storyboard>,
  reset: (ep) => api.storyboardReset(ep),
  saveBrief: (ep, brief) => api.storyboardBrief(ep, brief),
  saveShot: (ep, shot, patch) => api.storyboardShot(ep, shot, patch),
  async renderShot(ep, shot, level) {
    await until(await api.storyboardRenderShot(ep, shot, level));
    return api.storyboard(ep);
  },
  async renderLevel(ep, level, onProgress) {
    // 预览、正式先配音时 step 为“配音”（done/total 是句子数），之后是镜头数（2026-12-17）
    await until(await api.storyboardRenderLevel(ep, level), (j) => { if (j.progress?.total != null) onProgress?.(j.progress.done || 0, j.progress.total, j.progress.step); });
    return api.storyboard(ep);
  },
  approve: (ep, shot, level) => api.storyboardApprove(ep, shot, level),
  approveLevel: (ep, level) => api.storyboardApprove(ep, null, level),
  async compose(ep) { await until(await api.storyboardCompose(ep)); return api.storyboard(ep); },
  async remix(ep) { await until(await api.storyboardRemix(ep)); return api.storyboard(ep); },
  shotCode: (ep, shot) => api.storyboardShotCode(ep, shot),
  assetImpact: async (name) => (await api.assetImpact(name)).refs
};
