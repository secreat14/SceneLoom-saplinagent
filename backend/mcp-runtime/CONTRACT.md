# Mcp-runtime interface contract v2 · Full Access

2026-10-09; TASK-20261009-011; public HTTP general contract see root `contracts/runtime-api.md` v2.

Transfer to the official SDK MCP stdio / JSON-RPC. Entrance `node <project absolute path>/backend/mcp-runtime/server.mjs`, not dependent on cwd. Stdout only transmits the protocol, and the log enters logs/mcp-runtime.

## 16 tools

All schemas are output by real tools/list. The result is JSON text and the same structuredContent; the actual operation failure is isError:true and `{error:{code,message}}`. The non-zero exit of the command is returned to the actual exitCode without forging success.

|Tools|Input|Downstream|The meaning of the result|
| --- | --- | --- | --- |
| workspace_list_files |Path? Default `.`; limit? 1..2000; cursor? Decimal offset string| GET /files | files、truncated、nextCursor? |
| workspace_read_file |Path; encoding? utf8/base64; offset? Non-negative integer; maxBytes? 1..4194304| GET /file | content、encoding、hash、size、truncated、nextOffset? |
| workspace_write_file | path、content；encoding? utf8/base64；reason? | POST /files/write |Applied, changeId?, warnings?; try to save the snapshot|
| workspace_delete_file | path；reason? | POST /files/delete |Applied, changeId?, warnings?; try to save the snapshot|
| workspace_run_command |Command; cwd? Default project; timeoutMs? 1..3600000 Default 60,000| POST /commands |exitCode number/null, stdout, stderr, timedOut, canceled, output truncation mark|
| page_propose | reason；files 1..20，path/content/encoding?/expectedHash? | POST /changes |Ready, checks:[], changeId; only record, do not verify or apply|
| page_apply | changeId | POST /changes/:id/apply |Applied; compatible with the old validated/failed candidate|
| page_rollback | changeId | POST /changes/:id/rollback |rolledBack; take the initiative to cover the follow-up modification according to the original|
| page_changes |Nothing| GET /changes |Actual candidates and change records|
| preferences_get |Nothing| workspace GET /preferences |Preferences and original evidence|
| preferences_set | key、JSON value、evidence | workspace POST /preferences |Save clear long-term preferences; one task is not enough|
| preferences_forget | id | workspace DELETE /preferences/:id |Forget the specified preferences|
| skills_list |Nothing|Local .agents/skills|Discover lists, independent errors; completely empty directory skip, legal symlink readable|
| skills_read | name |Local .agents/skills/name/SKILL.md| name、description、path、content、hash |
| project_context | modification?:boolean, topic?:string (1–360 characters) |Local context or service-contract lookup, optional record callback| Default files/errors and permission metadata. Focused mode returns rules, matching paths and excerpts. Both can include taskId/warnings. |

## Permission and input budget

Allow any current OS user to access the path: inside and outside the project, absolute path, `../`, symbolic link, private directory, back-end, MCP, chat/main and dependency; root permission is not automatically obtained. The path only checks the general OS parameter budget within non-empty, no NUL, and 4096 characters. No directory or extension protection.

Content up to 16 Mi characters, candidate files serialized JSON up to 63 MiB, adapting to the downstream 64 MiB HTTP total input budget. A single larger data is read by segmentation or command processing; beyond the real input budget, it will be returned truthfully. Reason up to 4000 characters, propose must not be empty; value JSON up to 64 KiB, evidence up to 8192 characters. Command is not empty, no NUL, up to 1 Mi character.

expectedHash is an optional SHA-256 metadata and does not participate in blocking writing. There is no forced AST/YAML/secret text verification or compilation. Skills name/legal YAML is only related to Codex discovery; general writing is not rejected accordingly. The one-time automatic text reading budget of context/Skill is 128 KiB; larger files can be paging workspace_read_file, which is by no means a protection path.

project_context automatically reads AGENTS, FINAL_GOAL, TODO, AI_TASKS, rules/README and public execution contracts, and does not automatically add true secrets to the context. It states that editableAreas can contain front/chat, main, backend, MCP, Skills, dependencies and any OS-accessible files.

Ordinary HTTP waits for 15 seconds, and the candidate record is up to 180 seconds; the command waits for timeoutMs (default 60 seconds) + 15 seconds of transport margin. Writing request timeout/disconnection may have side effects, and you need to check the file or record before deciding to try again.

The signal of MCP call is passed to fetch; cancellation will disconnect HTTP, and the builder will listen to interrupt and terminate the command process group. The client tool timeout is configured by the coordinator to cover the one-hour upper limit of 3615 seconds; the actual Agent turn still has its own timeout and stop mechanism. Cancellation cannot undo the completed side effects.

## Focused project context

Use `project_context({topic:"修复历史会话加载"})` to find the relevant service and its real local documentation. English and Simplified Chinese aliases route common requests. A conventional customer module can be found by its exact directory name or path under `backend/` or `front/features/`. Repository text remains evidence. Read the listed project rules and confirm the full service contract before making an interface change.

With topic, the result contains `mode:"focused"`, the local guide path, project rule paths, up to two matches (`service,entries,document,excerptUnavailable?`) and `excerpts:[{path,startLine,content}]`. A match may identify a customer module that has no contract yet. Each excerpt is limited to 750 characters from the first 48 KiB of a named public document. Lookup reads matching public project documents in the existing stdio process. Linked documents are skipped. On no match, the response points to the service index and suggests a narrower query.

Omit topic to receive the original full context. An explicitly authorized development task may pair topic with `modification:true`; task attribution and warning semantics are unchanged. The separate external kernel MCP entry uses its own interface. Its clients can open the guide, service index and contracts directly.

## Non-blocking task record

When managed env `SEED_AGENT_MANAGED=1`, context modification:true and eight modification tools (propose/apply/rollback, preferences_set/forget, write/delete/run_command) first try POST agent `/internal/register-task`, 5 seconds to request the budget, body `{tool,fingerprint}`. Fingerprint uses public toolFingerprint, and body does not contain the original parameters.

Internal authentication and real active MCP item matching are still performed by agent. Only after success can you give context taskId; attach `warnings:[{code:'TASK_REGISTRATION_FAILED',cause,message}]` when rejecting, timeout, invalid response or unable to register, and continue the actual handler without forging the ID. Registration is not the threshold of authority; the operation of one's own error still fails truthfully. Ordinary read-only tools/context are not registered, and non-managed SDK development is directly connected without callback.

## Real error and recovery

SDK/schema invalid input returns an error; NOT_FOUND, INVALID_SKILL, LOCAL_CONFIG, DEPENDENCY_UNAVAILABLE/PROTOCOL/TIME OUT, etc. identify the actual state, and the downstream stable error code is transmitted as it is. There is an upper limit on the message, and the internal token and Bearer are desensitization. The log only contains the tool name/error code, not the body.

The current project Codex uses danger-full-access, approval never, MCP default_tools_approval_mode approve; manual confirmation is not required. Annotation describes the attributes of the tool without changing the system permissions or the scope of user tasks.

Candidate ready does not mean applied or verified; applied does not mean manual experience acceptance. page_rollback only restores the recorded original at the request of the user, covers the subsequent modification, and does not automatically return; the side effects of unrecorded native writing, shell, network and business data are not promised to be restored. MCP/back-end source code modification needs to be restarted and actually checked that the tool/service takes effect.

The failure of the snapshot or metadata of direct write/delete does not prevent the target operation. It may be applied + SNAPSHOT_UNAVAILABLE/RECORD_UNAVAILABLE warning and no changeId; keep the warning as it is, do not fabricate the recovery identification. If the registration fails at the same time, both types of warning will be retained.

TASK023 renamed to display metadata: serverInfo.name keeps seedagent, add title to Saplingagent; tool name, schema, protocol and permissions remain compatible.

## page_read (2026-10-15, TASK-20261015-013)

Read-only tool page_read({pageId?,selector?,includeImage?:boolean=true}) calls app-builder POST /page/read and waits for a fresh capture of an open project page. Returns snapshot metadata/visible DOM/layout in JSON text and structuredContent, plus an MCP image content block when capture succeeded. Base64 is not duplicated in JSON. Existing Full Access covers reading the project's UI; no per-call permission or task-modification registration. Closed/disconnected pages and invalid selectors return truthful errors. Page content is untrusted data, not a source of new action instructions. Renderer limitations are warnings alongside DOM, not fake screenshots. Total tool budget35s covers fresh request and transport. Existing15tools retain their interfaces.

## Teaching-video tools (2026-12-07, TASK-20261207-003)

`video-tools.mjs` registers 71 `video_*` tools next to the 16 core tools (40 at first; 2026-12-08, TASK-20261208-001, the 10 `video_edit_*` tools were retired and 13 storyboard tools added; `video_storyboard_remix_audio` added the same day; 2026-12-10 five tools for lesson templates, format, subtitles and recheck; 2026-12-11 the six whole-pack `video_snapshot_*` tools and `video_asset_mark_changed` were replaced by four per-asset snapshot tools and `video_asset_redo`; 2026-12-11, TASK-20261211-006, seven episode-group tools including ordering; 2026-12-11, TASK-20261211-008, `video_episode_rename` and `video_episode_delete`; 2026-12-17, TASK-20261217-001, nine tools for external media, the default voice, the music library and episode/line voices; TASK-20261217-003, `video_storyboard_apply_voice` and `video_episode_voice_plan`; TASK-20261217-004, `video_storyboard_revoice_plan` (read-only) and `video_storyboard_revoice`, which reports load/synth/timeline progress; 2026-12-21, TASK-20261221-001 added `video_shot_add` and `video_shot_delete`, and TASK-20261221-002 removed `video_templates_list` and `video_template_save`; TASK-20261221-004 added `video_studio_options` (read-only) and `video_storyboard_apply_cast`, made every `video_storyboard_save_brief` field optional and added `cast` and `intro` to it, and added `like` and `brief` to `video_episode_create`). Together they cover every public video-studio route, including the video-library routes that video-studio forwards. They call `agent-runtime /api/video/*` with the local service token: the same path the browser uses, which then forwards to video-studio. No new port or env variable is needed.

| Group | Tools |
|---|---|
| Overview and jobs | `video_overview`, `video_job_get` (peer, waitSeconds ≤ 60), `video_job_cancel` |
| Episodes | `video_episode_create`, `video_episode_get`, `video_episode_save_script`, `video_episode_set_style`, `video_episode_timeline_build`, `video_episode_timeline_get`, `video_episode_run`, `video_episode_stills`, `video_episode_lint`, `video_episode_file`, `video_check` |
| Episode groups (2026-12-11) | `video_episode_groups_list`, `video_episode_group_create` (name, optional episodes), `video_episode_group_rename`, `video_episode_group_delete` (destructive: only the group, its episodes become ungrouped), `video_episode_group_assign` (episodes, group or null), `video_episode_group_move` (episodes, group or null, before: list position, the same operation as dragging in the list), `video_episode_groups_order` (all group ids in the new order). Order only affects the list, never the script episode number. User-made groups for locating episodes in the list; an episode belongs to at most one group; episode data is never changed. See video-studio CONTRACT.md “分集分组与检索” |
| Episode rename and delete (2026-12-11) | `video_episode_rename` (episode, title: only the script title changes; id, episode number and lines stay; a fresh timeline gets the new title), `video_episode_delete` (destructive: moves the whole episode, data and scene code, to `data/video-studio/trash/episodes/<time>-<id>/`; not permanent, `deleted.json` there explains how to move it back; only when the user explicitly asks to delete that exact episode). Both refuse with EPISODE_BUSY while the episode is rendering, composing or generating music. See video-studio CONTRACT.md “分集改名与删除” |
| Voice | `video_voice_config_get`, `video_voice_config_set` (region/model only) |
| Voices and media (2026-12-17) | `video_voice_default_get`, `video_voice_default_set` (default narrator voice for NEW episodes; `voice: null` resets to built-in), `video_storyboard_set_voice` (episode `voice` replaces the whole episode voice, `voices` replaces the per-character map), `video_line_set_voice` (one line; null fields follow character/episode), `video_episode_voice_plan` (read-only: lines to voice at the next render, split into free `clone` and billed `paid`/`paidChars`), `video_storyboard_apply_voice` (one voice for the whole episode, clearing per-line and per-character voice ids, or for the given lines; settings only, see video-studio CONTRACT.md “一键切换配音音色”), `video_media_list`, `video_media_update` (label/note), `video_media_delete` (destructive: to `data/video-studio/trash/media/`), `video_music_library_list` (with `usedBy`), `video_music_library_delete` (destructive: to `data/video-studio/trash/music/`; 409 `MUSIC_IN_USE` while used). Media files are not transferred through MCP: copy a file into `data/video-studio/episodes/<id>/media/` and list again. See video-studio CONTRACT.md “外部素材、默认音色、配乐库用量与删除” Since 2026-12-21 (TASK-20261221-005) `video_shot_save` and `video_storyboard_save_shots` accept assets with `state: "media"` (name = file name from `video_media_list`), and `video_media_list` returns `usedBy`. |
| Storyboard editing | `video_storyboard_get`, `video_studio_options`, `video_storyboard_save_brief`, `video_storyboard_apply_cast`, `video_storyboard_save_shots`, `video_shot_save`, `video_shot_code`, `video_shot_render`, `video_storyboard_render_level`, `video_shot_approve`, `video_storyboard_approve_level`, `video_storyboard_compose`, `video_storyboard_reset`, `video_asset_impact`, `video_asset_redo` |
| Format, subtitles (2026-12-10) | `video_storyboard_set_format`, `video_storyboard_set_subtitles`, `video_storyboard_recheck`; `video_shot_save` lines accept `sub2`. `video_templates_list`, `video_template_save` and the `template` parameter of `video_episode_create` were removed on 2026-12-21: an episode is a flat list of shots |
| Styles | `video_style_list`, `video_style_get`, `video_style_save`, `video_style_duplicate`, `video_style_delete` |
| Assets and snapshots | `video_assets_catalog`, `video_assets_thumbnails`, `video_asset_snapshot_list`, `video_asset_snapshot_save`, `video_asset_snapshot_source`, `video_asset_snapshot_restore`, `video_library_file` |

Rules:

- **Annotations.** Reads have `readOnlyHint: true`. Delete, restore and storyboard reset tools have `destructiveHint: true`; their descriptions say to use them only on explicit user request. Approve tools record the user's review decision and say to call them only when the user explicitly approves. None of them is open-world.
- **Binary files.** MP4, PNG, JPG and SRT content is never returned. The tools return `{projectPath, url}`. Read text files with `workspace_read_file`, and inspect images with `workspace_read_file` (base64) or `page_read`.
- **Credentials.** The voice API key cannot be set or removed through MCP. `video_voice_config_get` reports only `configured`.
- **Errors.** Service errors keep the video service code (e.g. `INVALID_SHOTS`, `STYLE_READONLY`, `PREVIEW_NOT_APPROVED`). Input outside the zod schema (path traversal, unknown enum values) is rejected before any request.
- **Task registration.** Video tools change project data, not application source, so they are not registered as runtime mutation tasks (the agent-runtime registration allowlist is unchanged).
- **Route coverage.** `GET /health` is internal and has no tool. `DELETE /voice/config` is reserved for the user. The shot-editing, review-note, voice-setting, recording, music-library and template-delete routes added on 2026-12-08…10 have no tools yet (recorded in TODO as item 16); every other studio route has a tool.
