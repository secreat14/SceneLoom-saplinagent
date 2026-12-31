// ai视频工作台的 MCP 工具：覆盖 video-studio 对外的全部接口（出片、分镜剪辑、素材库、风格库、校验、配音设置）。
// 调用路径与浏览器相同：MCP → agent-runtime /api/video/*（带本地服务令牌）→ video-studio → 其他视频服务。
// 二进制文件（MP4、PNG、JPG、SRT）不经 MCP 传输，只返回项目内路径和浏览器地址；需要内容时用 workspace_read_file。
// 配音 API Key 只能由用户在界面里填写或删除，这里不提供写入/删除密钥的工具。

const DATA = 'data/video-studio';
const ID = /^[a-z][a-z0-9_-]{0,39}$/;
const STYLE = /^[a-z][a-z0-9-]{1,39}$/;
const SNAP = /^\d{8}-\d{6}-[a-z0-9]{4}$/;
const JOB = /^[0-9a-f-]{36}$/;
const GROUP = /^g-[0-9a-f]{8}$/;
const PEERS = ['video-render', 'video-voice', 'video-compose', 'video-library'];
const enc = (s) => encodeURIComponent(s);
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('cancelled'), { name: 'AbortError' })); }, { once: true });
});

export const VIDEO_TOOL_NAMES = [];

export function registerVideoTools({ tool, request, z }) {
  const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
  const idempotentWrite = { ...write, idempotentHint: true };
  const destructive = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };
  const video = (path, { method = 'GET', body, timeout = 30_000, signal } = {}) => request('agent', '/api/video' + path, { method, body, timeout, signal });
  const add = (name, description, schema, handler, annotations) => { VIDEO_TOOL_NAMES.push(name); tool(name, description, schema, handler, annotations); };

  const episodeId = z.string().regex(ID).describe('Episode id, e.g. ep01');
  const styleId = z.string().regex(STYLE).describe('Style id, e.g. classroom-warm');
  const snapId = z.string().regex(SNAP).describe('Snapshot id, e.g. 20261208-014500-ab12');
  const assetName = z.string().regex(/^[a-z][a-z0-9_]{0,30}$/).describe('Registered asset name, e.g. monitor');
  const format = z.enum(['landscape', 'portrait']);
  const peer = z.enum(PEERS).optional().describe('Service that owns the job, as returned in the job-start result (peer). Omit for pipeline jobs.');
  const jobPath = (id, p) => '/jobs/' + id + (p ? '?peer=' + p : '');
  /** 文件位置：项目内路径（workspace_read_file 可读）+ 浏览器地址（界面可播放/下载） */
  const where = (projectPath, url) => ({ projectPath, url });

  // ---------- 总览与任务 ----------
  add('video_overview', 'Teaching-video studio overview: episodes with per-format pipeline status, styles, service health (render browser, ffmpeg, voice configured) and running jobs. Start here before any video work.', {},
    (a, extra) => video('/overview', { signal: extra.signal }), read);

  add('video_job_get', 'Read a video job (pipeline, storyboard render/compose, stills, check, thumbnails). Pass peer exactly as returned when the job started. waitSeconds (0–60) polls until the job leaves running or the wait ends; long renders need repeated calls. state is running/done/failed/cancelled; only done means success.', {
    jobId: z.string().regex(JOB), peer, waitSeconds: z.number().min(0).max(60).optional(),
  }, async ({ jobId, peer: p, waitSeconds = 0 }, extra) => {
    const end = Date.now() + waitSeconds * 1000;
    let job = await video(jobPath(jobId, p), { signal: extra.signal });
    while (job.state === 'running' && Date.now() < end) {
      await sleep(Math.min(3000, Math.max(200, end - Date.now())), extra.signal);
      job = await video(jobPath(jobId, p), { signal: extra.signal });
    }
    return { ...job, log: Array.isArray(job.log) ? job.log.slice(-40) : job.log };
  }, read);

  add('video_job_cancel', 'Cancel a running video job. Pass peer as returned when it started. Partial outputs may remain; inspect status afterwards.', {
    jobId: z.string().regex(JOB), peer,
  }, ({ jobId, peer: p }, extra) => video('/jobs/' + jobId + '/cancel' + (p ? '?peer=' + p : ''), { method: 'POST', signal: extra.signal }), write);

  // ---------- 分集 ----------
  const actor = z.string().regex(/^[^"'`<>\\{}\u0000-\u001f\u007f]{1,31}$/).refine((s) => !!s.trim() && !s.startsWith('_')).describe('A character: any library asset name (video_assets_list), or a plain name such as 老师 for one that is not modeled yet. Once it is modeled, replace the plain name with the asset name');
  const briefFields = {
    topic: z.string().max(80).optional(), audience: z.string().max(40).optional(),
    minutes: z.number().int().min(0).max(120).optional().describe('Target length in minutes; 0 = no limit, let the content decide'),
    notes: z.string().max(1000).optional(), cast: z.array(actor).max(20).optional().describe('Characters of this episode; new and still-blank shots use them'),
  };
  add('video_episode_create', 'Create a new episode: a flat list of blank shots (shots, default 5), each with one placeholder line. Episodes have no sections (no question/concept/example/summary). Then write the lines with video_episode_save_script (script.template stays "shots"; every line goes, in order, into the single segments entry whose id is "shot"), split them into shots with video_storyboard_save_shots, and write the scene code as described by the teaching-video-episode Skill. Add or delete shots later with video_shot_add / video_shot_delete.', {
    id: episodeId, title: z.string().min(1).max(40),
    shots: z.number().int().min(1).max(200).optional().describe('Number of shots the user asked for'),
    episode: z.number().int().min(0).max(999).optional().describe('Episode number drawn on the title card (NOT the number of shots); omit to use the smallest unused number'),
    lang: z.enum(['zh', 'en']).optional().describe('Language of the episode and its placeholder lines'),
    like: episodeId.optional().describe('Copy the settings of this existing episode: visual style, title card and series name, pauses, subtitle settings, audience, length and characters. Only when the user asked to follow an earlier episode; omit for a neutral start (no characters, camera, audience or series name are filled in)'),
    brief: z.object(briefFields).optional().describe('What the user already said about the episode; overrides what like copies'),
  }, (b, extra) => video('/episodes', { method: 'POST', body: b, signal: extra.signal }), write);

  add('video_episode_get', 'Read an episode: full script.json (lines, segments, actions, style) and status per format (voice, timeline, render, compose, verify, renderedStyle, renderStale).', { id: episodeId },
    ({ id }, extra) => video('/episodes/' + enc(id), { signal: extra.signal }), read);

  add('video_episode_save_script', 'Replace an episode script.json. The service validates the whole script and returns errors without saving if invalid. Read the current script first and keep fields you do not intend to change. Changing lines invalidates voice/timeline for changed lines only.', {
    id: episodeId, script: z.record(z.string(), z.any()).describe('Complete script object, same shape as video_episode_get().script'),
  }, ({ id, script }, extra) => video('/episodes/' + enc(id) + '/script', { method: 'PUT', body: script, signal: extra.signal }), idempotentWrite);

  add('video_episode_set_style', 'Choose the style (palette/light/font/subtitle) an episode renders with. Geometry never changes. The next render re-renders all segments; renderStale shows that.', {
    id: episodeId, style: styleId,
  }, ({ id, style }, extra) => video('/episodes/' + enc(id) + '/style', { method: 'PUT', body: { style }, signal: extra.signal }), idempotentWrite);

  add('video_episode_timeline_build', 'Rebuild the episode timeline from the script and existing voice audio (no rendering). Returns duration, frames, segments and subtitle count.', { id: episodeId },
    ({ id }, extra) => video('/episodes/' + enc(id) + '/timeline', { method: 'POST', signal: extra.signal }), idempotentWrite);

  add('video_episode_timeline_get', 'Read the full built timeline.json (per-line timing, segments, subtitles, actions).', { id: episodeId },
    ({ id }, extra) => video('/episodes/' + enc(id) + '/timeline', { signal: extra.signal }), read);

  add('video_episode_run', 'Start the production pipeline for one episode and format. steps run in fixed order: voice (TTS, needs the user-configured voice key; may incur provider cost), timeline, render (Chromium frames), compose (ffmpeg MP4+SRT), verify. Returns a job (no peer); follow with video_job_get waitSeconds. Rendering a full episode takes minutes.', {
    id: episodeId, format: format.default('landscape'),
    steps: z.array(z.enum(['voice', 'timeline', 'render', 'compose', 'verify'])).min(1).optional(),
    segmentSeconds: z.number().min(5).max(60).optional(),
  }, ({ id, ...b }, extra) => video('/episodes/' + enc(id) + '/run', { method: 'POST', body: b, signal: extra.signal }), write);

  add('video_episode_stills', 'Render still frames at given seconds for visual review (uses the episode style). Returns a job with peer video-render; when done, result.files lists images under the episode stills folder. The set is also saved as the page\'s Preview frames for that format (stills/preview-<format>.json). Inspect them with workspace_read_file (base64) or page_read.', {
    id: episodeId, format: format.default('landscape'), times: z.array(z.number().min(0)).min(1).max(24), scale: z.number().min(0.1).max(1).optional(),
  }, async ({ id, ...b }, extra) => {
    const job = await video('/episodes/' + enc(id) + '/stills', { method: 'POST', body: b, signal: extra.signal });
    return { ...job, stillsFolder: DATA + '/episodes/' + id + '/stills' };
  }, write);

  add('video_episode_lint', 'Static checks of the episode scene code (determinism, palette use, registered assets). Read-only.', { id: episodeId },
    ({ id }, extra) => video('/episodes/' + enc(id) + '/lint', { method: 'POST', timeout: 70_000, signal: extra.signal }), read);

  add('video_episode_file', 'Locate an episode output file (e.g. out/landscape/ep01_landscape.mp4, out/landscape/ep01_landscape.srt, stills/...). Returns the project path and browser URL; binary data is not returned. Text files such as SRT can be read with workspace_read_file.', {
    id: episodeId, path: z.string().min(1).max(300).regex(/^(?!\/)(?!.*\.\.)[\w./-]+$/),
  }, async ({ id, path }) => where(DATA + '/episodes/' + id + '/' + path, '/api/video/episodes/' + enc(id) + '/files/' + path.split('/').map(enc).join('/')), read);

  add('video_check', 'Start the cross-episode consistency check (asset fingerprints vs assets.lock.json). updateLock:true accepts current assets as the new baseline — only when the user approved the visual change. Returns a job with peer video-render.', {
    updateLock: z.boolean().optional(),
  }, ({ updateLock = false }, extra) => video('/check', { method: 'POST', body: { updateLock }, signal: extra.signal }), write);

  // ---------- 分集分组（2026-12-11，TASK-20261211-006）：用户自建，只用于列表定位；一个分集最多属于一个分组 ----------
  const groupId = z.string().regex(GROUP).describe('Episode group id, e.g. g-0a1b2c3d (from video_episode_groups_list)');
  const groupName = z.string().min(1).max(30).describe('Group name, 1–30 characters; names are unique ignoring case');
  const groupEpisodes = z.array(episodeId).min(1).max(200);
  add('video_episode_groups_list', 'List the user-made episode groups that organise the studio episode list: {groups:[{id, name, episodes, createdAt, updatedAt}], ungrouped:[episode ids]}. An episode belongs to at most one group. Groups never change episode ids, scripts, storyboards or approvals. video_overview also returns this as episodeGroups.', {},
    (a, extra) => video('/episode-groups', { signal: extra.signal }), read);
  add('video_episode_group_create', 'Create an episode group. Optional episodes are moved into it (out of any other group). Use it only when the user asks to organise episodes; group names are the user\'s labels.', {
    name: groupName, episodes: z.array(episodeId).max(200).optional(),
  }, (b, extra) => video('/episode-groups', { method: 'POST', body: b, signal: extra.signal }), write);
  add('video_episode_group_rename', 'Rename an episode group.', { group: groupId, name: groupName },
    ({ group, name }, extra) => video('/episode-groups/' + enc(group), { method: 'PATCH', body: { name }, signal: extra.signal }), idempotentWrite);
  add('video_episode_group_delete', 'Delete an episode group. Only the group is removed; its episodes become ungrouped and are not changed. Confirm with the user first.', { group: groupId },
    ({ group }, extra) => video('/episode-groups/' + enc(group), { method: 'DELETE', signal: extra.signal }), destructive);
  add('video_episode_group_assign', 'Move episodes into a group (they leave their previous group), or pass group null to move them back to ungrouped.', {
    episodes: groupEpisodes, group: groupId.nullable(),
  }, (b, extra) => video('/episode-groups/assign', { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);
  add('video_episode_group_move', 'Reorder episodes in the studio list (the user can also drag them): put the episodes, in the given order, into group (null = ungrouped) just before the episode `before`, or at the end when before is omitted. Also moves them out of their previous group. Order only affects the list, never the episode number in the script.', {
    episodes: groupEpisodes, group: groupId.nullable(), before: episodeId.nullable().optional().describe('Episode already in the target that the moved episodes go in front of; omit or null for the end'),
  }, (b, extra) => video('/episode-groups/move', { method: 'PUT', body: { ...b, before: b.before ?? null }, signal: extra.signal }), idempotentWrite);
  add('video_episode_groups_order', 'Set the display order of the episode groups. groups must list every current group id exactly once (read them with video_episode_groups_list first); otherwise GROUP_ORDER_MISMATCH.', {
    groups: z.array(groupId).max(100),
  }, (b, extra) => video('/episode-groups/order', { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);
  // 分集改名、删除（2026-12-11，TASK-20261211-008）：删除是整集移到回收站，只在用户明确要删哪一集时用
  add('video_episode_rename', 'Rename an episode: changes only the title in its script (the id, episode number and lines stay). A fresh timeline gets the new title too, so the next render of the opening uses it; already rendered stills, clips and finished videos keep the old title until re-rendered. Refused with EPISODE_BUSY while the episode is rendering, composing or generating music.', {
    episode: episodeId, title: z.string().min(1).max(40).describe('New title, 1–40 characters, no line breaks'),
  }, ({ episode, title }, extra) => video('/episodes/' + enc(episode), { method: 'PATCH', body: { title }, signal: extra.signal }), idempotentWrite);
  add('video_episode_delete', 'Delete an episode by moving all of it to the recycle folder data/video-studio/trash/episodes/<time>-<id>/ (data/ = script, storyboard, voice, stills, clips and finished videos; scene/ = its scene code). Not a permanent delete: deleted.json in that folder says how to move it back. Also removes it from its group. Use only when the user explicitly asks to delete this exact episode, and confirm the id and title with them first. Refused with EPISODE_BUSY while it is rendering, composing or generating music.', {
    episode: episodeId,
  }, ({ episode }, extra) => video('/episodes/' + enc(episode), { method: 'DELETE', signal: extra.signal }), destructive);

  // ---------- 配音设置（密钥仅限用户在界面里操作） ----------
  add('video_voice_config_get', 'Read voice (TTS) settings: provider, region, model, whether a key is configured (never the key itself), available regions/models/emotions.', {},
    (a, extra) => video('/voice/config', { signal: extra.signal }), read);

  add('video_voice_config_set', 'Change voice region and/or model. The API key cannot be set or removed through MCP: ask the user to enter it in the studio Voice settings panel.', {
    region: z.string().min(1).max(40).optional(), model: z.string().min(1).max(80).optional(),
  }, (b, extra) => video('/voice/config', { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);

  // ---------- 默认音色、换音色（2026-12-17）：声音克隆在素材库“音色素材”里，分集音色在 02 分镜处理 → 镜头 → 配音里选 ----------
  const voiceId = z.string().min(1).max(100).describe('MiniMax voice id (e.g. Chinese (Mandarin)_Straightforward_Boy) or a local cloned voice clone:<profile id> (free, made on this computer; only voices the user has finished with Generate in the library work)');
  const voiceSetting = z.object({ voice_id: voiceId.nullable().optional(), speed: z.number().min(0.5).max(2).nullable().optional(), emotion: z.string().max(20).nullable().optional() });
  add('video_voice_default_get', 'Read the default narrator voice used for NEW episodes (voice, the built-in fallback, whether a custom default is set, its label and time). Existing episodes keep their own voice.', {},
    (a, extra) => video('/voice/default', { signal: extra.signal }), read);
  add('video_voice_default_set', 'Set the default narrator voice for NEW episodes only (existing episodes are unchanged; change those with video_storyboard_set_voice). voice null resets to the built-in voice. Cloned voices: use the profile voiceId (clone:<id>) and a label such as the profile name.', {
    voice: z.object({ voice_id: voiceId, speed: z.number().min(0.5).max(2).optional(), emotion: z.string().max(20).optional() }).nullable(),
    label: z.string().max(60).optional(),
  }, (b, extra) => video('/voice/default', { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);
  add('video_storyboard_set_voice', 'Set the episode narrator voice and/or per-character voices (keys are speaker names used in lines: character asset names or plain character names). voice REPLACES the episode voice (voice_id required; include the speed/emotion you want to keep, read them with video_storyboard_get first); voices REPLACES the whole per-character map; omit either to leave it unchanged. Refused with STORYBOARD_BUSY while rendering. Lines whose effective voice changed are re-voiced at the next render: MiniMax voices are billed per character, clone:<id> voices are free and local. Confirm with the user before switching to a paid voice for a whole episode.', {
    id: episodeId, voice: voiceSetting.optional(), voices: z.record(actor, voiceSetting).optional(),
  }, ({ id, ...b }, extra) => video('/storyboards/' + enc(id) + '/voice', { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);

  add('video_line_set_voice', 'Voice settings of ONE line: speaker (a character of the episode: asset name or plain character name; null = narrator), voice_id, speed, emotion. A field set to null or "" goes back to following the character/episode voice; omitted fields stay. The line is re-voiced at the next render (MiniMax voices billed, clone:<id> free). Refused with STORYBOARD_BUSY while rendering.', {
    id: episodeId, line: z.string().min(1).max(16).describe('Line id, e.g. q1'),
    speaker: actor.nullable().optional(), voice_id: voiceId.nullable().optional(),
    speed: z.number().min(0.5).max(2).nullable().optional(), emotion: z.string().max(20).nullable().optional(),
  }, ({ id, line, ...b }, extra) => video('/storyboards/' + enc(id) + '/lines/' + enc(line) + '/voice', { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);
  add('video_episode_voice_plan', 'Estimate the voicing the next render of an episode will do, without calling any paid API: lines (voiced lines in total), todo (lines that need voicing now), chars, ids, configured (MiniMax key set), clone (todo lines with clone:<id> voices: local and free), paid and paidChars (todo lines and characters that go to MiniMax and are billed). Check this before rendering or switching voices so you can tell the user what will be charged.', { id: episodeId },
    ({ id }, extra) => video('/episodes/' + enc(id) + '/voice-plan', { signal: extra.signal }), read);
  add('video_storyboard_apply_voice', 'Switch many lines to ONE voice in a single step (settings only; nothing is voiced or billed now). Without lines: the whole episode, so the episode voice_id becomes it and every per-line voice_id and per-character voice_id is cleared (speed/emotion stay), meaning every line uses this voice. With lines (e.g. all line ids of one shot): those lines use it; a line whose inherited voice (character > episode) already equals it just keeps following. Refused with STORYBOARD_BUSY while rendering. Lines are re-voiced at the next render: clone:<id> voices are free and local, MiniMax voices are billed per character, so confirm with the user before switching many lines to a paid voice.', {
    id: episodeId, voice_id: voiceId, lines: z.array(z.string().min(1).max(40)).min(1).max(500).optional().describe('Line ids; omit for the whole episode'),
  }, ({ id, ...b }, extra) => video('/storyboards/' + enc(id) + '/voice/apply', { method: 'POST', body: b, signal: extra.signal }), idempotentWrite);

  // 重配方案与带逐句进度的重配（2026-12-17，TASK-20261217-004）
  const revoiceArgs = {
    id: episodeId,
    lines: z.array(z.string().min(1).max(40)).min(1).max(500).optional().describe('Line ids; omit for the whole episode (then only lines that need voicing)'),
    voice_id: voiceId.optional().describe('Switch these lines (or the whole episode) to this voice first, like video_storyboard_apply_voice'),
    force: z.boolean().optional().describe('Re-voice the listed lines even if unchanged. Default true when lines are given without voice_id, otherwise false; must be false without lines'),
  };
  add('video_storyboard_revoice_plan', 'Plan a re-voicing without voicing or billing anything: items (each line to voice with its shot, text, chars, voice_id, provider clone|minimax, reason new|missing|text|voice|speed|emotion|forced, est seconds), clone/paid line and character counts (paid = MiniMax, billed), skipped (kept recordings, already up to date), engine (clone model installed/loaded), steps (apply voice → load clone model → voice each line → rebuild timeline, with estimated seconds), impact (shots whose preview/final will need re-rendering; stills are drafts and are not affected) and est total seconds. Show this to the user before video_storyboard_revoice.', revoiceArgs,
    ({ id, ...b }, extra) => video(sbPath(id, '/revoice/plan'), { method: 'POST', body: b, signal: extra.signal }), read);
  add('video_storyboard_revoice', 'Re-voice now, following the same plan as video_storyboard_revoice_plan (with voice_id the voice is switched first). MiniMax lines are billed per character: get the user\'s consent first; clone:<id> lines are free and local. Fails fast with TTS_NOT_CONFIGURED, ENGINE_NOT_INSTALLED, EPISODE_BUSY, INVALID_LINE, INVALID_VOICE or INVALID_FORCE. Returns a job; video_job_get shows progress {phase load|synth|timeline|done, done, total, current line, finished:[{id, dur, provider}]} and result {lines, synthesized, timeline, pending, impact}. Re-voiced lines make the preview/final of their shots stale; stills stay as they are.', revoiceArgs,
    ({ id, ...b }, extra) => video(sbPath(id, '/revoice'), { method: 'POST', body: b, signal: extra.signal }), write);

  // ---------- 外部素材（2026-12-17）：用户导入的实拍视频、照片、录音或任何其他文件 ----------
  const mediaName = z.string().min(1).max(120).regex(/^(?!\.)[^/\\]+$/).describe('Media file name as listed by video_media_list, e.g. 实拍样片.mp4');
  add('video_media_list', 'List the external media of an episode (real footage, photos, recordings or any other file the user imported on the 02 Storyboard page → External tab): name, kind (video/image/audio/other), size, duration, resolution, codecs, the user label and note (what it shows and how they plan to use it), project path and browser URL. Files live in ' + DATA + '/episodes/<id>/media/. To import a file the user points you to, copy it into that folder (keep the extension; no leading dot); the next list picks it up and probes it. usedBy lists the shots that carry the file. The renderer does not read these files: a photo is shown by copying its pixels into the episode scene code (teaching-video-studio skill, item 18); video and audio cannot be rendered yet, so agree on a plan with the user first.', { id: episodeId },
    ({ id }, extra) => video('/episodes/' + enc(id) + '/media', { signal: extra.signal }), read);
  add('video_media_update', 'Change the label (one line, up to 60 characters) and/or note (up to 2000 characters) of one external media file. The file itself is not changed.', {
    id: episodeId, name: mediaName, label: z.string().max(60).regex(/^[^\r\n]*$/).optional(), note: z.string().max(2000).optional(),
  }, ({ id, name, ...b }, extra) => video('/episodes/' + enc(id) + '/media/' + enc(name), { method: 'PATCH', body: b, signal: extra.signal }), idempotentWrite);
  add('video_media_delete', 'Move one external media file to ' + DATA + '/trash/media/ (with a .json note of its label and note); not a permanent delete. Shots that carry it (usedBy in video_media_list) keep a reference to a missing file. Only when the user explicitly asks to remove this exact file.', {
    id: episodeId, name: mediaName,
  }, ({ id, name }, extra) => video('/episodes/' + enc(id) + '/media/' + enc(name), { method: 'DELETE', signal: extra.signal }), destructive);

  // ---------- 音乐素材（全局配乐库，2026-12-17 起在素材库里） ----------
  add('video_music_library_list', 'List the shared background-music library (' + DATA + '/music/): file (music/<name>), duration, size, whether AI-generated, browser URL and usedBy (episodes whose bgm.json or bgm.chain.json use it). Choosing music for an episode is done per episode (bgm.json), not here.', {},
    (a, extra) => video('/music/library', { signal: extra.signal }), read);
  add('video_music_library_delete', 'Move one library track to ' + DATA + '/trash/music/ (not permanent). Refused with 409 MUSIC_IN_USE (detail.usedBy) while any episode uses it. Only when the user explicitly asks.', {
    name: z.string().min(1).max(200).regex(/^(?!\.)[^/\\]+$/).describe('Track file name without the music/ prefix, e.g. long_i.mp3'),
  }, ({ name }, extra) => video('/music/library/' + enc(name), { method: 'DELETE', signal: extra.signal }), destructive);

  // ---------- 分镜（剪辑页）：大纲 → 镜头 → 静帧/预览/正式逐级渲染 → 合成 ----------
  const shotId = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/).describe('Shot id from video_storyboard_get, e.g. shot-2');
  const level = z.enum(['stills', 'preview', 'final']).describe('stills (3 frames) → preview (480p 15fps) → final (1080p 30fps)');
  const cameraText = z.string().max(40).describe('Free text, e.g. 中景 or 从桌面往上摇');
  const assetRef = z.union([
    z.object({ name: actor.describe('Library asset name; a plain name is allowed while state is "new"'), label: z.string().min(1).max(20), state: z.enum(['library', 'new']).describe('library = already modeled; new = must be built in scene/assets and registered before rendering') }),
    z.object({ name: mediaName, label: z.string().max(255).optional(), state: z.literal('media').describe('media = external media of this episode; name is the file name from video_media_list') }),
  ]);
  const sbPath = (id, p = '') => '/storyboards/' + enc(id) + p;

  add('video_storyboard_get', 'Read an episode storyboard (created from the script on first read): brief, shots in order with lines (voice/subtitle text and measured duration), visual description, camera, cast, assets (state "media" = external media the user attached; details with label, note and project path are in the read-only media field of the shot), start/end seconds, and per-level state (todo/rendering/ready/approved/stale with reason) and outputs; plus composed video state. Start here for any editing (剪辑) work.', { id: episodeId },
    ({ id }, extra) => video(sbPath(id), { timeout: 60_000, signal: extra.signal }), read);

  add('video_storyboard_save_brief', 'Save the storyboard brief: topic, audience, target length, notes, characters of the episode (cast) and the title card (intro). Omitted fields stay as they are. cast applies to new and blank shots; to change the shots already written use video_storyboard_apply_cast. A changed intro rebuilds the timeline and makes the affected results stale; the same values as before restore them.', {
    id: episodeId, ...briefFields,
    intro: z.object({
      name: z.string().max(20).optional().describe('Series name on the title card and at the top right; empty = not shown'),
      total: z.number().int().min(0).max(60).optional().describe('Episodes in the season = number of progress dots; 0 = none'),
      episode: z.number().int().min(0).max(999).optional().describe('Episode number on the title card'),
      seconds: z.number().min(0).max(30).optional().describe('Title card length; 0 = no title card'),
      gap: z.number().min(0).max(10).optional().describe('Pause between lines in seconds'),
    }).optional(),
  }, ({ id, ...b }, extra) => video(sbPath(id, '/brief'), { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);

  add('video_storyboard_apply_cast', 'Set the characters of EVERY shot to the episode characters (brief.cast). Shots whose cast changes become stale and must be redone. Use only when the user asked for the same characters everywhere.', { id: episodeId },
    ({ id }, extra) => video(sbPath(id, '/cast/apply'), { method: 'POST', body: {}, timeout: 60_000, signal: extra.signal }), idempotentWrite);

  add('video_studio_options', 'Characters, cameras, audiences, voices and series names already used in the existing episodes, most used first. They are suggestions only: camera and audience are free text, and any library asset or a plain name can be a character.', {},
    (a, extra) => video('/options', { signal: extra.signal }), read);

  add('video_storyboard_save_shots', 'Replace the whole shot breakdown after writing the script with video_episode_save_script. lineIds of all shots, concatenated in order, must equal the script line order. Give each shot a title that says what it covers. Keep existing shot ids where the shot is the same so render results survive; changed shots become stale. Omitted cast and camera keep the current values of the shot; new shots take the episode characters. Use the characters the user or the brief names, never robot/kid by default. Mark assets missing from the library as state "new". Send back the state "media" assets the user attached to a shot; leaving them out removes them.', {
    id: episodeId,
    shots: z.array(z.object({
      id: shotId.optional(), title: z.string().min(1).max(60), lineIds: z.array(z.string().min(1).max(16)).min(1),
      visual: z.string().max(2000), camera: cameraText.optional(), cast: z.array(actor).max(20).optional(), assets: z.array(assetRef).max(40).optional(),
    })).min(1).max(200),
  }, ({ id, shots }, extra) => video(sbPath(id, '/shots'), { method: 'PUT', body: { shots }, timeout: 60_000, signal: extra.signal }), idempotentWrite);

  add('video_shot_save', 'Save one shot: title, visual, camera, cast, assets, and the voice/subtitle text of its own lines (written back to script.json). assets replaces the whole list, so include the entries to keep, also the external media (state "media"). Any content change bumps the revision and marks its rendered levels stale. Change only the shot the user asked about.', {
    id: episodeId, shot: shotId,
    title: z.string().min(1).max(60).optional(), visual: z.string().max(2000).optional(), camera: cameraText.optional(),
    cast: z.array(actor).max(20).optional(), assets: z.array(assetRef).max(40).optional(),
    lines: z.array(z.object({ id: z.string().min(1).max(16), tts: z.string().min(1).max(300), sub: z.string().max(300).optional(), sub2: z.string().max(300).optional().describe('Second-language subtitle (bilingual subtitles); empty string removes it') })).optional(),
  }, ({ id, shot, ...b }, extra) => video(sbPath(id, '/shots/' + enc(shot)), { method: 'PUT', body: b, timeout: 60_000, signal: extra.signal }), idempotentWrite);

  add('video_shot_add', 'Add blank shots to an episode (each gets one placeholder line to replace with video_shot_save). Give at most one position: after or before an existing shot. No position: at the end. Existing shots keep their ids and results. Refused with STORYBOARD_BUSY while rendering.', {
    id: episodeId, after: shotId.optional(), before: shotId.optional(),
    count: z.number().int().min(1).max(20).optional(), title: z.string().min(1).max(60).optional().describe('Only when adding one shot'), tts: z.string().min(1).max(300).optional().describe('Line text, only when adding one shot'),
  }, ({ id, ...b }, extra) => video(sbPath(id, '/shots'), { method: 'POST', body: b, timeout: 60_000, signal: extra.signal }), write);

  add('video_shot_delete', 'Delete shots together with their lines. Not permanent: description, lines and rendered files move to ' + DATA + '/trash/shots/<time>-<episode>/ (blank shots leave nothing). An episode keeps at least one shot (LAST_SHOT). In episodes made before 2026-12-21 the script still has several segments that the scene code reads times from; a segment whose last shot is deleted leaves the script. Scene code files stay: when codeSync is set afterwards, remove the deleted shots from the scene code. Use only when the user asked to remove these shots or to lower the shot count.', {
    id: episodeId, shots: z.array(shotId).min(1).max(200),
  }, ({ id, shots }, extra) => video(sbPath(id, '/shots/delete'), { method: 'POST', body: { shots }, timeout: 60_000, signal: extra.signal }), destructive);

  add('video_shot_code', 'Show a shot\'s scene code. For episodes split into shot files (scene/episodes/<id>/shots/<shot>.js) returns that file in full (kind "shot"); editing it only makes this shot and its neighbours stale. For single-file episodes returns the frame range and the code lines that reference the shot\'s lines (kind "excerpt"). Edit the file (teaching-video-episode Skill) to change what the shot shows, then re-render the shot.', { id: episodeId, shot: shotId },
    ({ id, shot }, extra) => video(sbPath(id, '/shots/' + enc(shot) + '/code'), { signal: extra.signal }), read);

  add('video_shot_render', 'Render one level of one shot. stills are a rough draft of the picture only: no voicing, no subtitles, timing estimated from the text where a line has no voice yet (free). preview needs approved stills and final needs approved preview: for these, lines without up-to-date voice are synthesized first (MiniMax voices use the user-configured key and are billed; clone:<id> voices are free) and the timeline is rebuilt, so previews carry voice and subtitles for fine-tuning. Returns a job (no peer); follow with video_job_get waitSeconds. Re-rendering a level marks later levels of that shot stale.', {
    id: episodeId, shot: shotId, level,
  }, ({ id, shot, level: l }, extra) => video(sbPath(id, '/shots/' + enc(shot) + '/render'), { method: 'POST', body: { level: l }, signal: extra.signal }), write);

  add('video_storyboard_render_level', 'Render one level for every shot that can render it and has no result or a stale one. stills: picture drafts only, no voicing and no subtitles. preview/final: voices missing lines first (MiniMax billed, clone free), then renders with voice and subtitles. Returns a job (progress done/total; while voicing, step is 配音); follow with video_job_get.', {
    id: episodeId, level,
  }, ({ id, level: l }, extra) => video(sbPath(id, '/render'), { method: 'POST', body: { level: l }, signal: extra.signal }), write);

  add('video_shot_approve', 'Approve a shot level that is ready, unlocking the next level. Approval is the user\'s review decision: call it only when the user explicitly approves.', {
    id: episodeId, shot: shotId, level,
  }, ({ id, shot, level: l }, extra) => video(sbPath(id, '/shots/' + enc(shot) + '/approve'), { method: 'POST', body: { level: l }, signal: extra.signal }), write);

  add('video_storyboard_approve_level', 'Approve every ready shot of one level. Only when the user explicitly approves the whole level.', {
    id: episodeId, level,
  }, ({ id, level: l }, extra) => video(sbPath(id, '/approve'), { method: 'POST', body: { level: l }, signal: extra.signal }), write);

  add('video_storyboard_compose', 'Compose the episode from all approved shot finals (narration, background music, fades, SRT and VTT), then verify. Writes out/<format>/<id>_<format>.mp4 for the storyboard current format (see video_storyboard_set_format). Refused until every final is approved. Returns a job; follow with video_job_get.', { id: episodeId },
    ({ id }, extra) => video(sbPath(id, '/compose'), { method: 'POST', signal: extra.signal }), write);

  add('video_storyboard_remix_audio', 'After the background music changed (bgm.json or its files), re-mix only the audio of preview/final review clips that still have the old music. The picture is not re-rendered and review/approval states stay the same. video_storyboard_get shows music.outdated (music is managed per episode in bgm.json, not per shot). Returns a job; follow with video_job_get.', { id: episodeId },
    ({ id }, extra) => video(sbPath(id, '/remix'), { method: 'POST', signal: extra.signal }), idempotentWrite);

  // ---------- 画幅、字幕、复查画面（2026-12-10） ----------
  add('video_storyboard_set_format', 'Switch the Edit-page storyboard between landscape (16:9) and portrait (9:16). Shots, lines and notes are shared; each format keeps its own render/review states and composed video, restored when switching back. Portrait uses the series portrait camera automatically.', {
    id: episodeId, format,
  }, ({ id, format: f }, extra) => video(sbPath(id, '/format'), { method: 'PUT', body: { format: f }, signal: extra.signal }), idempotentWrite);
  add('video_storyboard_set_subtitles', 'Change subtitle settings of an episode (stored in script.subtitles): burn (draw into the picture; false = soft mov_text track plus SRT/VTT), size 0.6–1.6, position bottom/raised/top, outline none/thin/normal/thick, box, bilingual (second line from each line\'s sub2; set sub2 with video_shot_save lines). Rendered results become stale.', {
    id: episodeId, burn: z.boolean().optional(), size: z.number().min(0.6).max(1.6).optional(), position: z.enum(['bottom', 'raised', 'top']).optional(),
    outline: z.enum(['none', 'thin', 'normal', 'thick']).optional(), box: z.boolean().optional(), bilingual: z.boolean().optional(),
  }, ({ id, ...b }, extra) => video(sbPath(id, '/subtitles'), { method: 'PUT', body: b, signal: extra.signal }), idempotentWrite);
  add('video_storyboard_recheck', 'After shared scene code changed (engine, series modules, assets), results are marked stale with reason "code". This re-renders them to a temporary folder and compares frame by frame: identical results get their previous state back (approved stays approved), changed ones stay stale. Returns a job; follow with video_job_get.', { id: episodeId },
    ({ id }, extra) => video(sbPath(id, '/recheck'), { method: 'POST', signal: extra.signal }), idempotentWrite);

  add('video_storyboard_reset', 'Rebuild the storyboard from the current script (2–3 lines per shot). Discards shot edits and render states: only on explicit user request.', { id: episodeId },
    ({ id }, extra) => video(sbPath(id, '/reset'), { method: 'POST', timeout: 60_000, signal: extra.signal }), destructive);

  add('video_asset_impact', 'List every episode and shot whose storyboard uses an asset (cast or assets), with level states. Check this before changing a shared asset and tell the user the impact.', {
    name: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/),
  }, ({ name }, extra) => video('/asset-impact/' + enc(name), { signal: extra.signal }), read);

  add('video_asset_redo', 'Redo old videos after an asset change. Call it once, as the LAST step, only when the user asked for it (the asset page option "AI 改完后自动重做旧视频" puts this in the request). For every episode (current format): recheck results whose scene code changed (unchanged ones get their state back), re-render the changed ones at their previous level (stills → preview → final) keeping their previous review state, and re-compose episodes that were composed before. Local rendering only: no voice synthesis, no music generation. If a redo is already running, the asset is queued for another pass. Returns a job (follow with video_job_get).', {
    name: assetName,
  }, ({ name }, extra) => video('/asset-impact/' + enc(name) + '/redo', { method: 'POST', signal: extra.signal }), write);

  // ---------- 风格库 ----------
  add('video_style_list', 'List styles (built-in and custom) with base, swatch colors, and the palette keys a style may set.', {},
    (a, extra) => video('/library/styles', { signal: extra.signal }), read);

  add('video_style_get', 'Read a style definition (only overridden fields) and its fully resolved values (palette, light, font, subtitle).', { id: styleId },
    ({ id }, extra) => video('/library/styles/' + enc(id), { signal: extra.signal }), read);

  add('video_style_save', 'Create or replace a custom style. Built-in styles are read-only (duplicate first). Fields: name, description, base (style id to inherit from), palette {key:#RRGGBB}, light {hemi{sky,ground,intensity}, key{color,intensity}, fill{color,intensity}} (intensity 0–5), font {family}, subtitle {size 24–120, primary, outline, outlineWidth 0–12}. Unknown keys are rejected. Keep text (ink) dark enough to read on boards.', {
    id: styleId,
    style: z.object({
      name: z.string().min(1).max(40), description: z.string().max(200).optional(), base: z.string().regex(STYLE).optional(),
      palette: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)).optional(),
      light: z.record(z.string(), z.any()).optional(), font: z.object({ family: z.string().max(300).optional() }).optional(),
      subtitle: z.object({ size: z.number().optional(), primary: z.string().optional(), outline: z.string().optional(), outlineWidth: z.number().optional() }).optional(),
    }),
  }, ({ id, style }, extra) => video('/library/styles/' + enc(id), { method: 'PUT', body: style, signal: extra.signal }), idempotentWrite);

  add('video_style_duplicate', 'Copy any style (including built-ins) to a new editable custom style id.', {
    id: styleId, newId: styleId, name: z.string().min(1).max(40).optional(),
  }, ({ id, newId, name }, extra) => video('/library/styles/' + enc(id) + '/duplicate', { method: 'POST', body: { id: newId, name }, signal: extra.signal }), write);

  add('video_style_delete', 'Delete a custom style (moved to library trash). Refused for built-ins and for styles other styles inherit from. Episodes still using it fall back to errors until switched; check video_overview first.', { id: styleId },
    ({ id }, extra) => video('/library/styles/' + enc(id), { method: 'DELETE', signal: extra.signal }), destructive);

  // ---------- 素材库 ----------
  add('video_assets_catalog', 'Modeled asset catalog: every registered character/prop (name, label, class, source file, bytes; one asset per file in scene/assets/), unregistered source files, thumbnail info for a style (stale flag) and the current model-pack hash.', {
    style: styleId.optional(),
  }, ({ style }, extra) => video('/library/assets' + (style ? '?style=' + enc(style) : ''), { timeout: 45_000, signal: extra.signal }), read);

  add('video_assets_thumbnails', 'Render asset thumbnails (320px PNG) in a style. Returns a job with peer video-library. Files land in data/video-studio/library/thumbs/<style>/.', {
    style: styleId.optional(), names: z.array(z.string().min(1).max(60)).max(50).optional(),
  }, (b, extra) => video('/library/jobs/thumbnails', { method: 'POST', body: b, signal: extra.signal }), write);

  add('video_asset_snapshot_list', 'Snapshots of ONE asset (its own source file, newest first, at most 10 kept per asset): id, time, kind (auto when its source changed / before-ai / backup before restore / manual), note, sha256, and whether it equals the current source.', {
    name: assetName,
  }, ({ name }, extra) => video('/library/assets/' + enc(name) + '/snapshots', { signal: extra.signal }), read);

  add('video_asset_snapshot_save', 'Save a snapshot of one asset (its source file and its assets.lock.json fingerprint) before you change it. Skipped when identical to its latest snapshot. The asset page already saves one when the user clicks "让 AI 修改"; saving again is harmless. Keeps the 10 newest per asset.', {
    name: assetName, note: z.string().max(200).optional(),
  }, ({ name, note }, extra) => video('/library/assets/' + enc(name) + '/snapshots', { method: 'POST', body: { note }, timeout: 45_000, signal: extra.signal }), write);

  add('video_asset_snapshot_source', 'Read the full source stored in one asset snapshot, plus whether it equals the current source.', {
    name: assetName, id: snapId,
  }, ({ name, id }, extra) => video('/library/assets/' + enc(name) + '/snapshots/' + id, { signal: extra.signal }), read);

  add('video_asset_snapshot_restore', 'Restore one asset from its snapshot (only the source file and fingerprint of that asset; other assets are untouched). The current source is first saved as a backup snapshot; restore reverts itself if the scene bundle fails. Refused while a render is running. Only on explicit user request; afterwards results using it show as stale (code) and can be rechecked or redone.', {
    name: assetName, id: snapId,
  }, ({ name, id }, extra) => video('/library/assets/' + enc(name) + '/snapshots/' + id + '/restore', { method: 'POST', timeout: 90_000, signal: extra.signal }), destructive);

  add('video_library_file', 'Locate a library file (thumbnail PNG or thumbs.json) by its library-relative path, e.g. thumbs/classroom-warm/Teacher.png. Returns project path and browser URL only.', {
    path: z.string().min(1).max(300).regex(/^(?!\/)(?!.*\.\.)(?!trash\/)[\w./-]+\.(png|json)$/),
  }, async ({ path }) => where(DATA + '/library/' + path, '/api/video/library/files/' + path.split('/').map(enc).join('/')), read);

  return VIDEO_TOOL_NAMES;
}
