# video-studio HTTP 契约 v1

2026-12-07，TASK-20261207-002。服务地址 `127.0.0.1:$SEED_VIDEO_STUDIO_PORT`。前端通过同源 `/api/video/<下列路径>` 调用，代理会去掉 `/api/video` 前缀。本机回环，不需要认证（与 Saplingagent 网关的浏览器同源策略一致）。所有请求体和响应体都是 JSON（文件下载除外），请求体上限 1 MiB。

失败统一返回 `{error:{service, code, message, detail?}}`，`service` 标明出错的是哪个服务（对端错误会原样带回 `service`）。

| 方法 地址 | 输入 | 成功输出 |
|---|---|---|
| GET /health | – | `{ready:true, service:'video-studio'}` |
| GET /overview | – | `{episodes:[EpisodeStatus], styles:[StyleSummary], formats:[{id,label,width,height}], segments, steps, services:{render,voice,compose,library}, jobs:[Job], episodeGroups:EpisodeGroups}`（`episodeGroups` 2026-12-11 新增，见文末“分集分组与检索”） |
| POST /episodes | `{id, title, shots?, episode?, lang?:'zh'\|'en', like?, brief?}` | 201 EpisodeStatus（`like`、`brief` 见文末“不写死的选项”；`shots` 镜头数 1–200，不给时 5 个，见文末“一集只有镜头”；`episode` 是片头上的第几集，不给时取没用过的最小号；生成每个镜头一句占位旁白的脚本；`lang:'en'` 时占位台词为英文，脚本写 `lang:'en'`。`template` 参数 2026-12-21 停用，传了也不起作用） |
| GET /episodes/:id | – | `{script, status:EpisodeStatus}` |
| PUT /episodes/:id/script | 完整 script.json | EpisodeStatus |
| POST /episodes/:id/timeline | – | timeline 摘要 |
| GET /episodes/:id/timeline | – | timeline.json |
| POST /episodes/:id/run | `{format:'landscape'\|'portrait', steps:['voice'\|'timeline'\|'render'\|'compose'\|'verify'], segmentSeconds?}` | 202 Job |
| POST /episodes/:id/stills | `{format, times:[秒]≤24, scale?}` | 202 Job（对端 video-render 的任务，查询时带 `?peer=video-render`）。出完自动保存：每个画幅一份索引 `stills/preview-<画幅>.json`（带生成时的指纹：时间线、风格、字幕设置、场景代码）；未知画幅 400 `INVALID_FORMAT` |
| GET /episodes/:id/stills?format= | – | 上次保存的抽帧预览 `{format, files, times, width, height, at, stale}`；没有时 `files:[]`、`at:null`。`stale` 为生成后变了的那一项：`timeline`（台词或时长）/ `style` / `subtitles` / `code`，没变或无法判断（渲染服务不可达）为 null。索引里列出但已不存在的文件不返回（2026-12-11，TASK-20261211-010） |
| POST /episodes/:id/lint | – | `{ok, results:[{name,ok,detail}]}` |
| GET /episodes/:id/files/<相对路径> | `?download=1` 可选 | 文件流；支持 Range；只开放 mp4/mp3/wav/srt/jpg/png/json |
| GET /jobs/:id | `?peer=video-render` 可选 | Job |
| POST /jobs/:id/cancel | – | Job |
| GET /jobs?episode=&limit= | – | `{jobs:[Job]}`（2026-12-09）：这一集最近的任务（新的在前，limit ≤ 50，log 只给最后 5 行）。任务记录落盘在 `data/video-studio/jobs.json`（最多 80 条），服务重启后仍可查；重启前还在运行的标为 `state:'interrupted'`，`error.code:'INTERRUPTED'`。Job 增加 `createdAt, finishedAt, dismissed` |
| POST /jobs/:id/retry | – | 202 Job（2026-12-09）：按原来的输入重新开始中断、失败或取消的任务（pipeline；storyboard 的级别渲染、镜头渲染、remix、compose；asset-redo 重做旧视频）。错误：JOB_NOT_FOUND 404、JOB_RUNNING 409、RETRY_UNSUPPORTED 400（如 AI 生成配乐，会扣费），以及原接口的错误（EPISODE_BUSY 等） |
| POST /jobs/:id/dismiss | – | Job（dismissed:true）：页面不再提示这个任务 |
| POST /check | `{updateLock?:boolean}` | 202 Job（video-render 一致性校验） |
| GET/PUT/DELETE /voice/config | 同 video-voice `/config` | 同 video-voice |
| GET /voice/usage | – | 同 video-voice `/usage`（2026-12-09） |
| GET /episodes/:id/voice-plan | – | 同 video-voice `/plan`：这一集还要配音几句、多少字（不调用付费接口；页面在渲染/出片前据此确认扣费） |
| PUT /episodes/:id/style | `{style: 风格 id}` | EpisodeStatus（先向 video-library 确认风格存在；写入 `script.style`，下次渲染全部分段重做） |
| GET /storyboards/:id | – | Storyboard（首次读取时按脚本生成：每段 2–3 句一个镜头）。声音字段（2026-12-08）：`music {configured, approx, cues, crossfade, outdated}`；`music` 另有 `mode, track, passes`。镜头里的 `music` 配乐段已于 2026-12-08 删除（配乐只按整集管理，见下面的配乐页接口）；`lines[].start`、`lines[].audio`（配音地址）；视频级输出 `output.music: current\|old\|none` |
| POST /storyboards/:id/reset | – | Storyboard（按脚本重新生成，丢弃镜头修改和渲染状态） |
| PUT /storyboards/:id/brief | `{topic?≤80, audience?≤40, minutes? 0–120（0 = 不限）, notes?≤1000, cast?:[角色], intro?:{name?, total?, episode?, seconds?, gap?}}` | Storyboard；没给的项保持原样（见文末“不写死的选项”） |
| PUT /storyboards/:id/shots | `{shots:[{id?, title, lineIds, visual, camera?, cast?, assets?}]}` | Storyboard；全部 lineIds 依次拼起来必须等于脚本台词顺序、镜头不跨段，否则 400 `INVALID_SHOTS`（`detail.errors`） |
| PUT /storyboards/:id/shots/:shot | `{title?, visual?, camera?, cast?, assets?:[{name,label,state:'library'\|'new'\|'media'}], lines?:[{id,tts,sub}]}` | Storyboard；只传要改的字段和句子；台词写回 script.json；内容变化时修订号 +1，已出的级别变 stale（`edited`），改回原样会恢复（见文末“自动保存”） |
| GET /storyboards/:id/shots/:shot/code | – | `{path, code, lines:[行号], kind:'shot'\|'excerpt'\|'none', entry}`：拆成镜头文件的分集返回该镜头文件全文（kind shot，前面加时间范围说明）；单文件分集返回帧范围和引用其台词的代码行（kind excerpt） |
| POST /storyboards/:id/shots/:shot/render | `{level:'stills'\|'preview'\|'final'}` | 202 Job（kind `storyboard`，不带 peer）；先补配音、重排时间线，再渲染；result `{shots, level}` |
| POST /storyboards/:id/render | `{level}` | 202 Job；整级渲染所有可渲染且未出结果或已过期的镜头；progress `{done, total, shot}` |
| POST /storyboards/:id/shots/:shot/approve | `{level}` | Storyboard；只有 `ready` 可通过，否则 409 `NOT_READY` |
| POST /storyboards/:id/approve | `{level}` | Storyboard；这一级所有 `ready` 的镜头都通过 |
| GET /storyboards/:id/music | – | 整集配乐页（2026-12-08）：`{episode, videoDuration, mode:'single'\|'chain'\|'none', track, trim:{from, to, loopFrom}, settings:{crossfade, bedLufs, fadeOut}, library:'music', tracks:[{file, name, duration, size, at, url, current, generated, source:'library'\|'episode'}], bed:{url, duration, passes, seams:[[start,end]]}\|null, prompt, model, lastGenerate}`。bed 是整集铺底（长度 = 成片长度），只有按当前配乐生成过才返回。2026-12-09 起 tracks 列的是全局配乐库（`music/<文件>`，所有分集共用，新导入的在前）；当前用的是这一集 `bgm/` 里的旧文件时也列出（source episode）。第一次读取时把各集 `bgm/` 里的曲目复制进配乐库，并把 bgm.json 里同样的文件改指向 `music/` |
| PUT /storyboards/:id/music | `{track:'music/<文件>'\|'bgm/<文件>'\|null, from?:秒}` | 同 GET。bgm.json 改为全集一首（null 为不用配乐）；from 是从曲子第几秒开始用（长曲子选段，0 到曲长−5 秒，保留 1 位小数；给了 from 时去掉第 1 遍截止点 to，早于 from 的循环点作废）；各曲目的选段和循环点记在 `trims`，换回时恢复；旧 `segments` 写法首次切换时备份为 bgm.chain.json。之后调用方应发 remix。错误：BGM_MISSING 400、INVALID_FROM 400、EPISODE_BUSY 409 |
| GET /storyboards/:id/music/peaks?file= | – | 选段用的波形（2026-12-09）：`{file, duration, peaks:[0–1 ×800]}`，按文件大小和修改时间缓存。错误：BGM_MISSING 404（不存在或越界）、PEAKS_FAILED 500 |
| GET /music/library | – | 全局配乐库（2026-12-09）：`{library:'music', tracks:[同上]}`；2026-12-17 起每首另带 `usedBy:[分集 id]`（见文末“外部素材、默认音色、配乐库用量与删除”） |
| POST /music/library?name=<原文件名> | 请求体是音频文件本身（Content-Type 随文件） | 201 曲目 `{file:'music/<文件>', name, duration, size, at, url, current:false, generated, source:'library'}`；文件存到 `data/video-studio/music/`，重名加 -2、-3；ffprobe 读不出时长的文件不保存。错误：UNSUPPORTED_AUDIO 400（只收 mp3/wav/m4a/aac/ogg/flac）、INVALID_AUDIO 400、BODY_TOO_LARGE 413（超过 300 MB） |
| GET /music/files/:name | – | 配乐库文件，支持 Range。错误：INVALID_PATH 400、FILE_NOT_FOUND 404 |
| POST /storyboards/:id/music/generate | `{prompt(≤2000), model?:'music-3.0'\|'music-2.6', use?:boolean}` | 202 Job（kind music）；转给 video-voice `/jobs/music`（会扣费，只请求一次）。提示词与最近一次结果写 `bgm/prompt.json`；生成的文件从这一集 `bgm/` 移进全局配乐库（2026-12-09）；use=true 且成功时直接换成新曲目。result `{file:'music/theme-<时间>.mp3', duration, model, traceId}`。2026-12-09 保留未删：这个账户的音乐接口返回 2153，等用户找到可用接口后再用。错误：INVALID_PROMPT 400、MUSIC_BUSY 409、TTS_NOT_CONFIGURED、MUSIC_NOT_AVAILABLE（2153）等（见 video-voice） |
| POST /storyboards/:id/remix | – | 202 Job；配乐换了以后，只给还是旧配乐的预览/正式试听片段重新混音（video-compose `/bed` + video-render `/jobs/clip` audioOnly），画面不重渲、审核状态不变；result `{remixed:['<镜头>/<级别>']}`。2026-12-08 起总是先生成整集铺底（配乐页试听用），没有旧片段时 remixed 为空 |
| POST /storyboards/:id/compose | – | 202 Job；所有正式版通过后，拼接各镜头正式版 → video-compose 合成 → 校验；写 `out/landscape/<id>_landscape.mp4` |
| GET /asset-impact/:name | – | `{asset, refs:[{episode,title,shot,shotTitle,levels}]}`（扫描全部分集的 storyboard.json） |
| POST /asset-impact/:name/mark | – | 旧接口（页面和 MCP 不再使用）：`{asset, marked}`：用到该素材的镜头已出级别变 stale（`asset:<name>`，2026-12-11 起同时记下 `was`），成片过期 |
| POST /asset-impact/:name/redo | – | 202 Job（kind `asset-redo`，input `{asset}`）：重做旧视频（2026-12-11）。按分集依次处理（正在渲染/出片的分集跳过）：先复查（同 recheck），画面变了的结果按原级别真正重渲（同一镜头 静帧→预览→正式），沿用过期前的审核状态并记 `redo:{at,asset}`；原来合成过、现在正式版全部通过的重新合成。只处理因代码变化（`code` 或旧的 `asset:<name>`）过期的结果，其他原因的跳过；只处理当前画幅；不配音、不生成配乐。已有重做在跑时返回那个任务并加 `queued:true`，跑完再来一遍。result `{asset, episodes:[{id, same, redone, skipped, composed} \| {id, busy:true} \| {id, error}]}`，progress 带 `episode, episodeIndex, episodes`。环境类错误（PEER_UNREACHABLE、PEER_UNAVAILABLE、FFMPEG_UNAVAILABLE、BROWSER_UNAVAILABLE）时整个任务停下、state=failed，重渲失败的结果仍标为代码变化需重做（保留 `was`），环境修好后重试即可接着处理（2026-12-11） |
| GET /asset-impact/:name/redo | – | `{asset, job: 最近一次涉及它、没被 dismiss 的 asset-redo 任务或 null, running: {id, asset, progress} \| null}`（素材库页显示进度用） |
| GET/POST/PUT/DELETE /library/* | 同 video-library | 原样转发到 video-library（风格库、素材库） |
| GET/POST/PATCH/DELETE /voice-clone/* | 同 voice-clone | 原样转发到 voice-clone（2026-12-16，TASK-20261216-001）：声音克隆页的引擎安装、音色、参考音上传、试听。voice-clone 没启动时返回 PEER_UNREACHABLE 类错误，页面提示重启应用 |

`/jobs/:id` 和 `/jobs/:id/cancel` 的 `?peer=` 可取 `video-render`、`video-voice`、`video-compose`、`video-library`、`voice-clone`（2026-12-16）。

Storyboard：`{episode, title, brief, style, revision, timelineStale, shots:[Shot], composed:{state, at, url, file, verify:{ok,passed,total}, reason}|null, demo:false}`。
Shot：`{id, title, lines:[{id,tts,sub,dur}], visual, camera, cast, assets, media?（挂着外部素材时才有，见文末“镜头里的外部素材”）, revision, start, end, frames:[f0,f1], levels:{stills|preview|final:{state:'todo'|'rendering'|'ready'|'approved'|'stale', at, reason, output}}}`。
- 静帧 output `{kind:'stills', files:[分集目录内相对路径]}`；预览/正式 output `{kind:'video', file(带旁白), video(只有画面), url, width, height, fps, duration, start:0, end}`。
- 镜头时间：第一个镜头从 0（含片头）开始，最后一个到片尾，首尾相接，按 30fps 取整帧。
- 静帧是画面草稿（2026-12-17，TASK-20261217-004）：不配音、不画字幕，用草稿时间线出图；指纹只记场景源码、风格、镜头修订号。见文末。
- 指纹（预览、正式）：每级结果记录场景源码哈希、风格、帧范围、台词与相对时长、镜头修订号；读取时对比，不同就变 stale，reason 依次为 `edited`、`timeline`、`style`、`code`；重做一级会让后面已出的级别变 stale（`upstream`）；服务重启打断的渲染变 `interrupted`。
- 场景源码哈希按镜头算：分集拆成镜头文件且镜头有同名文件时，为 `shots:<base>:<上一个>.<本镜头>.<下一个>`（来自 video-render `/info.sceneHashes`），改一个镜头文件只让它和相邻镜头变 `code`；否则用整个场景的 `/info.sceneHash`。
- 门槛：预览要静帧已通过，正式要预览已通过，合成要所有正式版已通过（409 `STILLS_NOT_APPROVED` / `PREVIEW_NOT_APPROVED` / `FINAL_NOT_APPROVED`）。
- 存储：`episodes/<id>/storyboard.json`（本服务写）；镜头产物 `episodes/<id>/shots/<shot>/stills/*.jpg`、`preview(.video).mp4`、`final(.video).mp4`（video-render 写）；合成登记表 `episodes/<id>/shots/compose/landscape/segments.json`（本服务写）。

EpisodeStatus：`{id, episode, title, lines, voiced, hasCode, style, timeline:{duration, frames, segments, stale}|null, formats:{landscape|portrait:{renderedFrames, frames, renderStale（含风格变化）, renderedStyle, video:{file,bytes,mtime}|null, verify:{ok,at,passed,total}|null}}}`。

Job：`{id, kind, state:'running'|'done'|'failed'|'cancelled'|'interrupted', progress, log(最近 40 行), result, error:{code,message}|null, createdAt, finishedAt, input}`。

## 错误码与前端处理

| code | HTTP | 含义 / 前端处理 |
|---|---|---|
| INVALID_EPISODE_ID / INVALID_FORMAT / INVALID_STEPS / INVALID_JSON / BODY_TOO_LARGE | 400/413 | 输入问题，提示后让用户修改 |
| INVALID_SCRIPT | 400 | `detail.errors` 列出每一条问题，逐条显示 |
| EPISODE_NOT_FOUND / FILE_NOT_FOUND / JOB_NOT_FOUND / NOT_FOUND | 404 | 刷新列表 |
| EPISODE_EXISTS | 409 | 换一个 ID |
| EPISODE_BUSY | 409 | 正在出片，等待或取消 |
| VOICE_MISSING | 409 | 先运行"配音"；`detail.missing` 为缺失句 |
| TIMELINE_MISSING | 409 | 先运行"时间线" |
| INVALID_PATH / UNSUPPORTED_FILE | 400 | 不应出现，属于调用错误 |
| INVALID_SHOT_ID / INVALID_LEVEL / INVALID_LINE / INVALID_ASSET / INVALID_PEER | 400 | 调用错误 |
| INVALID_SHOTS | 400 | `detail.errors` 逐条显示 |
| SHOT_NOT_FOUND | 404 | 刷新分镜 |
| INVALID_SPLIT / INVALID_MERGE / INVALID_MOVE / LAST_LINE / INVALID_VOICE / INVALID_NOTE | 400 | 镜头编辑或配音设置不合规，原样显示 message |
| NOTE_NOT_FOUND | 404 | 刷新分镜 |
| STORYBOARD_BUSY / EPISODE_BUSY | 409 | 这一集正在渲染或出片，等它结束 |
| STILLS_NOT_APPROVED / PREVIEW_NOT_APPROVED / FINAL_NOT_APPROVED / NOT_READY | 409 | 先通过上一级 |
| SHOT_RANGE_UNKNOWN / SHOT_RANGE_CHANGED / SHOT_FINAL_MISSING | 409 | 时间线缺台词或镜头时间变了，重新渲染该镜头 |
| STYLE_NOT_FOUND（来自 video-library） | 404 | 换一个存在的风格 |
| PEER_UNAVAILABLE / PEER_UNREACHABLE | 503/502 | 对端服务未启动，提示在设置里重启应用 |
| 对端错误（如 TTS_NOT_CONFIGURED、FFMPEG_UNAVAILABLE） | 对端状态 | 原样显示 message |

兼容性：v1。2026-12-08（TASK-20261208-001）停用剪辑工程接口 `/sources`、`/edits*`（替代：`/storyboards/*`），`/overview` 不再返回 `edits`。已有 `data/video-studio/edits/` 数据保留在磁盘上，不再读取。新增字段只追加；其余删除或改名需要升级到 v2 并同步 `docs/api-interfaces.html`。

## 镜头编辑、配音设置、录音与审阅批注（2026-12-09，TASK-20261208-001）

都返回新的 Storyboard（另注明的除外）；这一集正在渲染时返回 409 `STORYBOARD_BUSY`。拆分、合并、移动、增删台词会同时改写 script.json 和 storyboard.json，修订号 +1，已合成的成片变 stale。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| POST /storyboards/:id/shots/:shot/split | `{at: 句子编号}` | 从这一句起拆成新镜头（排在后面，沿用画面说明、机位、角色和素材，渲染状态从头开始）。`at` 必须是镜头第 2 句及以后，否则 400 `INVALID_SPLIT` |
| POST /storyboards/:id/shots/:shot/merge | – | 和后一个镜头合并（同一段），后一个镜头的批注并入。否则 400 `INVALID_MERGE` |
| POST /storyboards/:id/shots/:shot/move | `{dir: -1\|1}` | 和同一段里前/后一个镜头换位置，脚本里这一段的台词顺序跟着变。否则 400 `INVALID_MOVE` |
| POST /storyboards/:id/shots/:shot/lines | `{tts(1–300), sub?, after?: 句子编号}` | 在镜头里加一句（默认加在最后）。编号按镜头首句的字母前缀取下一个未用的数字（配音清单里还留着的编号也算用过，免得接上旧录音，2026-12-21） |
| POST /storyboards/:id/shots · POST …/shots/delete · PUT …/shot-count | 见文末“镜头数与增删镜头”（2026-12-21） | 增加、删除镜头，改镜头数 |
| DELETE /storyboards/:id/shots/:shot/lines/:line | – | 删掉这一句（配音文件保留）。镜头只剩一句时 400 `LAST_LINE` |
| POST /storyboards/:id/code-sync/dismiss | – | 去掉“画面代码要跟着改”的提醒 |
| PUT /storyboards/:id/lines/:line/voice | `{speaker?, voice_id?, speed?(0.5–2), emotion?}`；空字符串或 null 表示跟随 | 这句的配音设置写入 script.json；下次渲染时按 video-voice 的判断重新配音（扣费） |
| PUT /storyboards/:id/voice | `{voice?:{voice_id, speed?, emotion?}, voices?:{角色名:{voice_id?, speed?, emotion?}}}` | 全集音色与各角色音色。给了 `voices` 就整体替换；全集音色必须有 voice_id |
| POST /storyboards/:id/revoice | `{lines?:[句子编号] 1–500, voice_id?, force?}`（2026-12-17 扩展，旧的 `{lines}` 写法含义不变） | 202 Job（kind storyboard，input `{revoice}`）：重新配音（MiniMax 音色**会扣费**，克隆音色本机生成不扣费），然后重排时间线。详细输入、逐句进度和结果见文末“重配方案与进度” |
| POST /storyboards/:id/revoice/plan | `{lines?, voice_id?, force?}` | 重配方案（只读，不扣费，2026-12-17）：要配哪些句子、各走克隆还是 MiniMax、模型要不要加载、预计用时、配完后哪些镜头的预览/正式要重做。见文末 |
| POST /storyboards/:id/lines/:line/recording?name=<原文件名> | 请求体是音频文件（≤50 MB） | 转给 video-voice `/recording`：`{line, dur, provider:'recording'}` |
| DELETE /storyboards/:id/lines/:line/recording | – | 转给 video-voice：`{restored}`，true 表示改回了备份的 AI 配音；false 表示没有备份，下次渲染时重新 AI 配音 |
| POST /storyboards/:id/shots/:shot/notes | `{level, t?:镜头内秒数, text(1–1000), image?: data:image/jpeg\|png;base64,…(≤3 MB)}` | 加一条批注；截图存在 `shots/<镜头>/notes/<id>.jpg`。错误 400 `INVALID_NOTE`、413（截图太大） |
| PATCH /storyboards/:id/shots/:shot/notes/:note | `{done?:boolean, text?}` | 改批注 |
| DELETE /storyboards/:id/shots/:shot/notes/:note | – | 删掉批注和它的截图。不存在时 404 `NOTE_NOT_FOUND` |

Storyboard 新字段：`voice`、`voices`（脚本里的全集/角色音色）；`codeSync {at, kind:'split'|'merge'|'move'|'add'|'delete', kinds:[累计做过的几种], shots, removed:[已经去掉的镜头]}|null`（拆分、合并、移动、增加、删除后画面代码还没跟上；场景源码哈希一变就自动消失）。
Shot 新字段：`notes:[{id, level, t, text, at, done, image(地址), imageFile(分集目录内路径)}]`；`hasCode`（false 表示镜头还没有画面代码文件）；`levels.<级>.prev {at, output}`（重渲前的上一版，存在 `shots/<镜头>/prev/<级别>/`，用来对比）。
Shot.lines 新字段：`speed, emotion, voice_id, speaker`（这句自己的设置，null 为跟随）；`source:'ai'|'recording'|null`；`hasAiBackup`；`audio` 取自配音清单。
脚本校验（contracts/video-episode.mjs）：台词 `speed` 0.5–2、`speaker` 必须是素材名、`voice_id` ≤100 字；`voices` 必须是对象。配音优先级：这句 > `voices[speaker]` > `voice`。录音（provider recording）始终算已配好。

## 成片来源（2026-12-09，TASK-20261208-001）

整集出片（pipeline 的 compose 步骤）和剪辑页合成写同一个成片 `out/<画幅>/<id>_<画幅>.mp4`。合成成功后写 `out/<画幅>/compose-source.json {source:'pipeline'|'storyboard', at}`；EpisodeStatus 的 `formats.<画幅>.video` 增加 `source`（没有记录时为 null）。页面在要覆盖另一条流程的成片前先确认。

## 第三批：竖屏分镜、字幕设置、复查画面（2026-12-10，TASK-20261208-001）

> 教学结构模板已于 2026-12-21 停用（TASK-20261221-002，用户决定“一个片只要分镜”），替代见文末“一集只有镜头”。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| ~~GET /templates~~（2026-12-21 停用，404） | – | 原来返回 `{templates:[{id, label, labelEn, builtin, hint, hintEn, segments:[{id,label,labelEn,role}]}], default:'five-part'}`。内置 4 个：five-part、explain-practice、experiment、review-quiz；自定义模板存在 `data/video-studio/templates.json` |
| ~~POST /templates~~（2026-12-21 停用，404） | 模板 `{id, label, labelEn?, hint?, segments}`，或 `{fromEpisode, id?, label?}`（取这一集现有结构） | 201 模板。段落 2–8 个，`role` 取 question/concept/example/misconception/summary（决定机位和 HUD）。错误 400 `INVALID_TEMPLATE`（`detail.errors`）、409 `TEMPLATE_BUILTIN`（内置 id 不能覆盖）、409 `TEMPLATE_LIMIT`（最多 50 个） |
| ~~DELETE /templates/:id~~（2026-12-21 停用，404） | – | `{deleted}`。内置 409 `TEMPLATE_BUILTIN`，不存在 404 `TEMPLATE_NOT_FOUND`。已用这个模板的分集不受影响（结构写在各自的 script.json 里） |
| PUT /storyboards/:id/format | `{format:'landscape'\|'portrait'}` | Storyboard。切换剪辑页当前画幅；两种画幅的静帧/预览/正式版和成片各自保存（`board.alt`），竖屏输出在 `shots/<镜头>/portrait/`。错误 400 `INVALID_FORMAT` |
| PUT /storyboards/:id/subtitles | `{burn?, size?(0.6–1.6), position?:'bottom'\|'raised'\|'top', outline?:'none'\|'thin'\|'normal'\|'thick', box?, bilingual?}` | Storyboard。只把和默认不同的项写进 script.json `subtitles`，然后重排时间线；已出结果按 `subtitles` 原因过期。错误 400 `INVALID_SUBTITLES` |
| POST /storyboards/:id/recheck | – | 202 Job（kind storyboard，input `{recheck:true}`）：只处理因共享代码（`code`，2026-12-11 起也包括旧的 `asset:<name>` 标记）过期的结果，重渲到临时目录逐一比对（静帧比 JPEG 字节，片段比视频帧 framemd5）。没变的恢复成过期前的状态（`was`），所有正式版都恢复时成片也恢复。result `{same:[…], changed:[…], unknown:[…]}`（unknown：这一个结果无法比对，如原文件丢失，按需重做处理），progress `{done,total}`。环境类错误（渲染服务连不上、找不到 ffmpeg/浏览器）时立即停止并以该错误失败，结果保持需重做（2026-12-11） |

数据：
- 脚本：`template` 和多段 `segments` 只在 2026-12-21 以前建的分集里有（新分集见文末）：`template` 非 five-part 时才写；自定义模板的分集在 `segments[]` 里带 `label/labelEn/role`；台词新增 `sub2`（第二语言字幕，≤300 字，空字符串表示删除）；`subtitles` 见上。内置模板的分集段落必须按顺序取自模板，可以少几段（2026-12-21 起，以前必须齐全），不能乱序、重复或为空；自定义模板的分集 1–8 段。
- Storyboard 新字段：`format`、`formats.<画幅> {approved, stills, composed}`、`subtitles`（完整设置）、`lines[].sub2`。
- 结果指纹多一项 `subs`（字幕不是默认设置时）；过期原因多一个 `subtitles`。标记过期时记下原状态 `was`，复查用。
- 时间线新增 `template`、`segments[].label/labelEn/role`、`subtitleStyle`（不烧进画面时 video-compose 加字幕轨）。

新错误码：`INVALID_SUBTITLES`（400，按 detail 或 message 显示）。`INVALID_TEMPLATE`、`TEMPLATE_BUILTIN`、`TEMPLATE_LIMIT`、`TEMPLATE_NOT_FOUND` 随模板接口停用。`INVALID_FORMAT` 也用于画幅切换。

一键生成整集只在前端：建集（1 个镜头，镜头数由 AI 按时长定）→ 保存简介 → 生成一段给右侧 AI 的提示词（不自动发送）；进度按分镜和分集状态推算，不新增接口。

### 第三批复查修复（2026-12-10，TASK-20261208-001）

- 脚本可选字段 `lang: 'zh'|'en'`（只在 en 时写）；时间线跟着带 `lang`。音色仍默认中文，需要时在配音页签改。
- 整集出片的分段渲染登记 `segments.json` 增加 `timeline`（时间线内容指纹，`contracts/video-episode.mjs` 的 `timelineKey`）。EpisodeStatus `formats.<画幅>.renderStale` 在指纹不同时也为 true（字幕设置、字幕文字等不改帧数的变化）。旧登记表没有这个字段时只比帧数和风格。
- Storyboard `formats.<另一画幅>.approved` 只统计按当前指纹仍有效的正式版；不全有效时那一画幅的 `composed` 显示 `stale`。
- 镜头编辑（拆分、合并等）删掉的镜头，另一画幅里它的旧结果一并删除。
- 复查时单个结果出错（例如原文件丢了）只把它算作“需要重做”，不再让整个复查任务失败；取消仍立即停止。

## 分集分组与检索（2026-12-11，TASK-20261211-006）

用户自建的分集分组，用来在分集列表里检索和定位。**一个分集最多属于一个分组**（像文件夹）；不在任何分组里的分集算“未分组”。分组只影响列表的组织方式，不改分集 id、脚本、分镜和审核状态，也不写 `episodes/<id>/` 下的任何文件。检索（按分集 id、中英文标题过滤）只在前端做，不新增接口。

存储：`data/video-studio/episode-groups.json`（只由本服务写）：`{version:2, groups:[{id, name, episodes:[分集 id], createdAt, updatedAt}], ungrouped:[分集 id]}`。数组顺序就是列表里的显示顺序（分组顺序、组内分集顺序、未分组分集顺序）。分集目录暂时不存在时，文件里的记录保留，不主动清除；接口输出时只列现存分集。version 1 的旧文件读取时把各组分集按 id 排好（和以前的显示一样），下次写入时存成 version 2。

EpisodeGroups：`{groups:[{id:'g-<8 位十六进制>', name, episodes:[分集 id], createdAt, updatedAt}], ungrouped:[分集 id]}`。三处都按用户排好的顺序输出（2026-12-11 追加拖动排序）；`episodes` 和 `ungrouped` 只含现存分集。新建的分组排在最后；移进分组的分集排在组尾；移出、或所在分组被删除的分集排在未分组末尾；从没排过序的分集（包括新建的分集）按 id 排在未分组最后。顺序只影响列表，不改脚本里的集数 `episode`。分组名 1–30 字，首尾空白去掉，同名（不分大小写）不允许；最多 100 个分组（共享契约 `contracts/video-episode.mjs` 的 `GROUP_ID`、`GROUP_NAME_MAX`、`GROUP_LIMIT`、`validateGroupName`）。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| GET /episode-groups | – | EpisodeGroups |
| POST /episode-groups | `{name, episodes?:[分集 id] ≤200}` | 201 `{group, groups, ungrouped}`。给了 `episodes` 时把它们从原分组移进新分组 |
| PATCH /episode-groups/:group | `{name}` | `{group, groups, ungrouped}`：改名 |
| DELETE /episode-groups/:group | – | `{deleted, groups, ungrouped}`：只删分组，里面的分集变成未分组 |
| PUT /episode-groups/assign | `{episodes:[分集 id] 1–200, group: 分组 id \| null}` | EpisodeGroups：把这些分集移进分组（同时从原分组移出）；`group:null` 表示移出到未分组 |
| PUT /episode-groups/move | `{episodes:[分集 id] 1–200, group: 分组 id \| null, before?: 分集 id \| null}` | EpisodeGroups（2026-12-11 追加，拖动排序用）：把这些分集按给出的顺序放进 `group`（null 为未分组），插在 `before` 前面；`before` 为空时放到末尾。同组内调顺序也用它。`before` 必须是目标里的现存分集且不在 `episodes` 里，否则 400 `INVALID_POSITION` |
| PUT /episode-groups/order | `{groups:[分组 id]}` | EpisodeGroups（2026-12-11 追加）：分组的新顺序，必须正好是现有全部分组 id 的一个排列，否则 409 `GROUP_ORDER_MISMATCH`（分组刚被别处改过，刷新后重试） |

`GET /overview` 新增字段 `episodeGroups`（同 EpisodeGroups），页面每 10 秒刷新时一起拿到 AI 或另一页面做的分组改动。

错误码：

| code | HTTP | 含义 / 前端处理 |
|---|---|---|
| INVALID_GROUP | 400 | 分组 id 格式不对、名称为空或超过 30 字、`episodes` 不是 1–200 个分集 id；显示 message |
| INVALID_EPISODE_ID | 400 | `episodes` 里有格式不对的分集 id |
| EPISODE_NOT_FOUND | 404 | 要移动的分集不存在；刷新列表 |
| GROUP_NOT_FOUND | 404 | 分组已被删除；刷新列表 |
| GROUP_NAME_TAKEN | 409 | 已有同名分组；换一个名字 |
| GROUP_LIMIT | 409 | 分组已到 100 个；先删掉不用的 |
| INVALID_POSITION | 400 | 拖放位置不对（`before` 不在目标分组里，或就是被拖的分集）；刷新列表 |
| GROUP_ORDER_MISMATCH | 409 | 分组顺序列表和现有分组对不上；刷新后重试 |

兼容性：只追加接口和 `/overview` 字段，v1 不变。MCP 对应工具：`video_episode_groups_list`、`video_episode_group_create`、`video_episode_group_rename`、`video_episode_group_delete`、`video_episode_group_assign`，以及 2026-12-11 追加的 `video_episode_group_move`、`video_episode_groups_order`（`backend/mcp-runtime/video-tools.mjs`）。

前端（2026-12-11 追加）：“出片”页列表和“剪辑”页弹层里可以拖动分集（组内调顺序、拖到别的分组或未分组）和拖动分组标题调分组顺序；⋯ 菜单里有“上移/下移”，不用拖也能调。搜索时不能拖。

## 分集改名与删除（2026-12-11，TASK-20261211-008）

用户原话：“分集无法删除，在右边的菜单内加上 删除和修改名称 这2个按钮”。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| PATCH /episodes/:id | `{title}`：1–40 字（共享契约 `EPISODE_TITLE_MAX`），首尾空白去掉，不能有换行等控制字符 | EpisodeStatus（同 `/overview.episodes[]`）。只改脚本 `title`；分集 id、集数 `episode`、台词都不变。改名前时间线是新的（脚本没在它之后改过）时，`timeline.json` 里的 `title` 一起改，下次渲染片头就用新名字，时间线也不会因此显示过期；原来就过期的时间线不动。已出的静帧、片段和成片里还是旧名字，要重新出开头的镜头才会变。标题和原来一样时什么都不写 |
| DELETE /episodes/:id | – | `{deleted, title, trash, scene:[场景代码路径], episodeGroups}`。**不是永久删除**：整集移到回收站 `data/video-studio/trash/episodes/<时间>-<id>/`（共享契约 `EPISODE_TRASH_DIR`），其中 `data/` 是原分集目录（脚本、分镜与审核状态、配音、静帧、片段、成片），`scene/` 是 video-render 移来的场景代码；同一目录的 `deleted.json` 写了怎么放回去。同时从分组和排序里去掉这个 id，并记进 `data/video-studio/deleted-episodes.json`（示例分集删除后，服务重启不会再自动放回来）|

删除步骤：先把分集目录移进回收站，再调用 video-render `POST /episodes/:id/trash` 移场景代码；后一步失败（video-render 没开、这一集正在渲染）就把分集目录放回原处，整集不变，返回 video-render 的错误。放回原处也失败时返回 500 `DELETE_INCOMPLETE`，`detail.trash` 是回收站位置，需要手动移回。

错误码：

| code | HTTP | 含义 / 前端处理 |
|---|---|---|
| INVALID_EPISODE_ID | 400 | 分集 id 格式不对 |
| INVALID_TITLE | 400 | 标题为空、超过 40 字或有换行；显示 message |
| EPISODE_NOT_FOUND | 404 | 分集不存在（可能刚被删）；刷新列表 |
| EPISODE_BUSY | 409 | 这一集正在渲染、出片、生成配乐或重做旧视频（video-studio 或 video-render 判断）；等任务结束再试 |
| PEER_UNREACHABLE / PEER_UNAVAILABLE | 502 / 503 | 删除时 video-render 连不上；分集没有删，稍后重试 |
| DELETE_INCOMPLETE | 500 | 删除中途失败且没能放回；按 message 手动把回收站里的 `data` 移回 `data/video-studio/episodes/<id>` |

兼容性：只追加接口，v1 不变。MCP 对应工具：`video_episode_rename`、`video_episode_delete`（`backend/mcp-runtime/video-tools.mjs`；删除只在用户明确要删哪一集时用）。前端：“出片”页列表和“剪辑”页弹层里分集右边的 ⋯ 菜单有“改名”“删除这一集”，删除前弹确认框，删完显示回收站位置；删的是当前分集时自动切到列表第一集。

## 无旁白句（2026-12-11，TASK-20261211-009）

- 脚本台词新增 `hold`（秒，0.1–60，`contracts/video-episode.mjs` 的 `HOLD_MIN/HOLD_MAX`、`silentLine`）：写了 hold 的句子**不配音**，时间线上按 hold 占时间；`tts/sub/sub2` 照常写画面上的文字，用作字幕轨和分镜说明。适合大字卡、鼓点剪辑等没有旁白的片子。可以和普通句子混用。
- 时间线：hold 句 `{start, end, dur:hold, audio:null, hold:true}`；段落 `pre/post`、脚本 `gap` 照旧生效（整集按鼓点对齐时都设为 0）。
- EpisodeStatus 新增 `silent`（hold 句数）；`voiced` 把 hold 句算作已就绪，所以不会因为它们显示“配音未完成”或时间线过期。
- Storyboard `lines[]` 的 hold 句带 `hold`（秒）、没有 `audio`。
- `GET /episodes/:id/voice-plan`、整集出片的 voice 步骤、分镜渲染前的补配音都跳过 hold 句（不扣费）。
- 合成与校验见 video-compose CONTRACT“无旁白句”。
- 示例：分集 `sapling-power`（模板 `promo-beat`，风格 `store-power`，23 句全是 hold，按 128 BPM 鼓点排）。

## 外部素材、默认音色、配乐库用量与删除（2026-12-17，TASK-20261217-001）

用户原话要点：素材库下分“音乐素材 / 模型素材 / 风格素材”（声音克隆也作为素材放进素材库）；声音克隆里加“设置默认音色”按钮；在 02 分镜处理的配音里选音色；“加入一个外部视频导入功能，允许我导入一个实拍的视频，作为本集的素材……外部素材有时候可能是其他东西，都要允许”。页面改名（01 全局预览 / 02 分镜处理）不影响接口。

### 外部素材

文件原样存在 `data/video-studio/episodes/<id>/media/`（任何类型都允许），名称、备注和读出的时长尺寸写在同目录 `index.json`。手动放进这个文件夹的文件下次列出时自动登记并读时长尺寸（ffprobe）。**渲染流程不直接读这些文件**：照片由 AI 转成画面代码里的像素模块再画（技能 teaching-video-studio 第 18 条），视频和录音还不能进画面。镜头怎么引用它们见文末“镜头里的外部素材”。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| GET /episodes/:id/media | – | `{episode, items:[MediaItem], maxBytes, totalBytes}`，新导入的在前。没有 media 文件夹时 `items:[]`，不会建文件夹 |
| POST /episodes/:id/media?name=<原文件名>&label=<名称，可选> | 请求体就是文件本身（Content-Type 随文件；单个最多 8 GB，共享契约 `MEDIA_MAX_BYTES`） | 201 MediaItem。文件名去掉路径和 `\/:*?"<>|` 与控制字符，保留中文，最长 120 字（保留扩展名）；同名时加 `-2`、`-3`。先写临时文件 `.upload-<uuid>`，传完再改名，中断时删掉 |
| GET /episodes/:id/media/:name/file | `?download=1` 可选 | 文件流，支持 Range。mp4/m4v/mov/webm、常见图片、常见音频、pdf、txt 按原类型发；其他类型（含 svg、html）一律 `application/octet-stream` 加 `attachment`，避免在应用网址下执行 |
| PATCH /episodes/:id/media/:name | `{label?, note?}`：label 一行、最多 60 字（空字符串恢复为文件名）；note 最多 2000 字；至少给一个 | MediaItem。文件名不变（以后画面代码引用的是文件名） |
| DELETE /episodes/:id/media/:name | – | `{deleted, trash}`。**不是永久删除**：移到 `data/video-studio/trash/media/<时间>-<分集>-<文件名>`，同名 `.json` 记原位置、大小、名称和备注 |

MediaItem：`{name, file:'media/<name>', kind:'video'|'image'|'audio'|'other', ext, size, label（默认是去掉扩展名的文件名）, note, original（上传时的原文件名）, addedAt, updatedAt|null, duration|null, width|null, height|null, videoCodec|null, audioCodec|null, inline（能否在页面里直接预览）, url:'/api/video/episodes/<id>/media/<name>/file?v=<修改时间>', path:'data/video-studio/episodes/<id>/media/<name>'}`。类型按扩展名判断（共享契约 `MEDIA_KINDS` / `mediaKind`），不认识的是 `other`。

### 默认音色

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| GET /voice/default | – | `{voice:{voice_id, speed?, emotion?}, builtin:{同上}, custom, label|null, at|null}`；没设过时 `voice` 等于内置音色（`Chinese (Mandarin)_Straightforward_Boy`，speed 1.0，emotion happy），`custom:false` |
| PUT /voice/default | `{voice:{voice_id(1–100 字), speed?(0.5–2), emotion?}, label?(≤60)}`；`{voice:null}` 恢复内置 | 同 GET。写 `data/video-studio/voice-default.json`（恢复内置时删掉这个文件） |

默认音色只用于以后 `POST /episodes` 新建的分集（写进新脚本的 `voice`）；已有分集不变，换音色用 `PUT /storyboards/:id/voice`。克隆音色写 `clone:<音色编号>`（见 voice-clone 契约）。

### 配乐库用量与删除

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| GET /music/library | – | 每首多了 `usedBy:[分集 id]`：扫描每个分集的 `bgm.json` 和 `bgm.chain.json` 里出现的 `music/<文件>` |
| DELETE /music/library/:name | – | `{deleted:'music/<文件>', trash}`。**不是永久删除**：移到 `data/video-studio/trash/music/<时间>-<文件>`。有分集在用时拒绝 |

### 错误码

| code | HTTP | 含义 / 前端处理 |
|---|---|---|
| EPISODE_NOT_FOUND | 404 | 分集不存在；刷新列表 |
| INVALID_MEDIA_NAME | 400 | 文件名为空、以点开头、是 `index.json` 或带路径；换个文件名 |
| MEDIA_NOT_FOUND | 404 | 没有这个外部素材（可能刚删掉）；刷新列表 |
| BODY_TOO_LARGE | 413 | 超过 8 GB；先压缩或剪短 |
| UPLOAD_ABORTED | 400 | 上传中断（含用户取消）；重新导入 |
| EMPTY_FILE | 400 | 文件是空的 |
| INVALID_MEDIA_UPDATE | 400 | 名称或备注不合规（`detail.errors`）；显示 message |
| INVALID_VOICE | 400 | 默认音色的 voice_id/语速/情绪不对（`detail.errors`） |
| MUSIC_IN_USE | 409 | 这首配乐还有分集在用（`detail.usedBy`）；先在 02 分镜处理 → 配乐里换掉 |
| FILE_NOT_FOUND / INVALID_PATH | 404 / 400 | 配乐库里没有这首 / 文件名带路径 |

兼容性：只追加接口与字段，v1 不变。MCP 对应工具（`backend/mcp-runtime/video-tools.mjs`）：`video_media_list`、`video_media_update`、`video_media_delete`、`video_voice_default_get`、`video_voice_default_set`、`video_music_library_list`、`video_music_library_delete`；同时补上已有接口的工具 `video_storyboard_set_voice`（`PUT /storyboards/:id/voice`）和 `video_line_set_voice`（`PUT /storyboards/:id/lines/:line/voice`）。MCP 不传文件内容：导入由用户在页面上做，或由 AI 把文件复制进 media 文件夹后再列出。

## 一键切换配音音色（2026-12-17，TASK-20261217-003）

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| POST /storyboards/:id/voice/apply | `{voice_id(1–100 字), lines?:[句子编号] 1–500}` | Storyboard（同 `GET /storyboards/:id`）。**不给 lines（整集）**：全集音色的 voice_id 换成它（语速、情绪不变），删掉每句自己的 voice_id，删掉各角色音色里的 voice_id（角色的语速、情绪保留，空了的角色项去掉），之后整集每句都用这个音色。**给 lines（如一个镜头的句子）**：这几句的 voice_id 设成它；和这句本来会跟随的音色（角色 > 全集）相同时删掉这句的 voice_id，继续跟随 |

只改 script.json 里的设置，不配音、不扣费；下次渲染时按 video-voice 的判断重新配音：克隆音色（`clone:<编号>`）在本机生成、不扣费，其他音色走 MiniMax、按字数扣费（页面用 `GET /episodes/:id/voice-plan` 的 `clone`/`paid`/`paidChars` 显示）。

错误码：INVALID_VOICE 400（voice_id 为空、不是字符串或超过 100 字）；INVALID_LINE 400/404（lines 不是 1–500 个句子编号 / 脚本里没有这句，`detail.missing`）；STORYBOARD_BUSY 409（这一集正在渲染）；EPISODE_NOT_FOUND 404。MCP 工具：`video_storyboard_apply_voice`；同时补上 `GET /episodes/:id/voice-plan` 的只读工具 `video_episode_voice_plan`。

页面（同一任务）：配音页签的扣费提示按实际音色显示，克隆音色标“免费”，其他标“扣费”；“只重配这一句”的确认、新建分集表单的说明同理；配音页签上方用 voice-plan 显示下次渲染要配几句、各走哪边。

## 静帧是草稿，预览带配音字幕；重配方案与进度（2026-12-17，TASK-20261217-004）

### 静帧

- 静帧只按镜头需求出画面，**不配音、不画字幕**，给出大概的样子。渲染静帧（单个镜头或整级）不再先配音，也不扣费。
- 时间：用草稿时间线 `episodes/<id>/timeline-stills.json`（本服务写）。已配音且文本没变的句子用实测时长，其余按字数估算（中文每秒约 4.5 字，英文每秒约 2.6 词，再除以语速；无旁白句用 hold 秒数），字幕为空。每次渲染静帧前重写。
- 指纹只看画幅、场景源码、风格、镜头修订号。配音、时间线、字幕设置变化不再让静帧过期；以前因为这些原因（reason `timeline` / `subtitles`）标为需重做的静帧，读取时自动恢复为原来的状态（ready 或 approved）。
- 复查（recheck）静帧时同样用草稿时间线；镜头内容改过（`edited`）、风格或场景代码变了仍然要重做。
- 预览、正式不变：渲染前先给还没配音的句子配音，用正式时间线，带配音和字幕，用来精细调整。

### POST /storyboards/:id/revoice/plan（只读）

输入（都可选）：

| 字段 | 类型 | 说明 |
|---|---|---|
| lines | 句子编号数组 1–500，不重复 | 只看这几句；不给就是整集 |
| voice_id | 字符串 1–100 | 假设这些句子（不给 lines 时为整集）改用这个音色来估算；不改设置 |
| force | 布尔 | lines 里的句子即使没变也重配。默认：给了 lines 且没给 voice_id 时为 true（“只重配这几句”，与旧写法一致），其他情况为 false；不给 lines 时只能是 false（整集只配需要配的句子，传 true 返回 INVALID_FORCE 400） |

输出：

```
{ episode, scope:'lines'|'episode', voice_id|null, force,
  items:[{id, shot, text, chars, voice_id, provider:'clone'|'minimax', reason, est}],   // 要配的句子，按合成顺序；est 为预计秒数
  total, clone:{lines, chars}, paid:{lines, chars, configured},
  skipped:{recording, same},                       // 保留的录音句数、已是最新的句数
  engine: null | {installed, loaded, state, loadSeconds},   // 有克隆句时给出（voice-clone /status）；读不到时 {installed:null, ...}
  steps:[{key:'apply'|'load'|'synth'|'timeline', state:'todo'|'skip', est, n?}],
  impact:{shots:[{id, levels:['preview'|'final']}], stills:false},   // 配完后要重做的镜头（已出过预览或正式的）；静帧不受影响
  est }                                             // 预计总秒数
```

reason 同 video-voice `/plan` 的 items。预计时长：克隆按本机实测（每句约 2.5 秒 + 每字约 0.13 秒），模型没加载时加上次加载用时（没有记录按 20 秒）；MiniMax 每句约 1.5 秒 + 每字 0.02 秒。只是估计，页面在运行中按实际速度重新估算剩余时间。

### POST /storyboards/:id/revoice

输入同 plan。`voice_id` 给了时，先按 `POST /storyboards/:id/voice/apply` 的规则改设置（不给 lines 是整集），再配音。只配方案里的句子：给了 voice_id 时已是这个音色且最新的句子跳过；`force` 为 true 时 lines 里的句子都重配。

开始前就能判断的错误直接返回、不开任务：EPISODE_BUSY 409（`detail.jobId`）；INVALID_LINE 400/404；INVALID_VOICE 400；INVALID_FORCE 400；TTS_NOT_CONFIGURED 409（方案里有 MiniMax 句子但没配 Key）；ENGINE_NOT_INSTALLED 409（方案里有克隆句子但声音克隆引擎没装好）。

Job：kind storyboard，input `{id, revoice:[句子编号], voice_id|null, force, clone, paid}`。progress：

```
{ phase:'load'|'synth'|'timeline'|'done', done, total, current:句子编号|null, finished:[{id, dur, provider}], step }
```

load = 加载克隆模型；synth = 逐句合成（current 为正在合成的句子）；timeline = 重排时间线。result：`{lines:[句子编号], synthesized, timeline:{duration}|null, pending, impact}`。pending 为这一集还没配音的其他句子数；有句子没配音时不排正式时间线（timeline 为 null，渲染预览时会先配音再排），任务不算失败。

MCP：`video_storyboard_revoice_plan`（只读）、`video_storyboard_revoice`（MiniMax 音色会扣费，需要用户同意）。

## 一集只有镜头：镜头数与增删镜头（2026-12-21，TASK-20261221-001、TASK-20261221-002）

一集就是一串镜头，不分“问题 / 概念 / 例子 / 误解 / 总结”这类段落，也没有教学结构模板（用户决定：“一个片只要分镜，不需要保留写死的什么 问题 概念部分”）。新建分集填的是镜头数；`script.episode`（片头圆牌上的“第几集”）自动取没用过的最小正整数，仍可在脚本里改。

新分集的脚本：`template: 'shots'`，`segments` 只有一项 `{id:'shot', pre:0.6, post:0.6, lines:[…]}`，全部台词按顺序放在里面。写成多段或别的 id 时 400 `INVALID_SCRIPT`；保存时漏写 `template` 会自动补上。镜头编号 `shot-1`…，台词编号 `s1`…。时间线仍有一项 `segments`，`label` 为空。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| POST /storyboards/:id/shots | `{after?\|before?: 镜头 id, count?(1–20), title?, tts?}`，`after`、`before` 二选一 | Storyboard。加空白镜头；位置都不给时放到最后。`title`、`tts` 只在加 1 个时用 |
| POST /storyboards/:id/shots/delete | `{shots:[镜头 id]}` | Storyboard + `deleted:{shots, trash}`。连同台词一起删。`trash` 是回收站目录，全是空白镜头时为 null |
| PUT /storyboards/:id/shot-count | `{count(1–200), confirm?:[镜头 id]}` | Storyboard（减少时带 `deleted`）。变多：在最后加空白镜头。变少：先从后往前去掉空白镜头，不够再去掉最后几个 |
| ~~GET /templates/:id/plan~~ | – | 2026-12-21 停用（404），没有替代：镜头不再分到各段 |

- 每个镜头至少有一句台词，空白镜头带一句占位旁白（“这里写这个镜头的旁白。” / “Placeholder for this shot.”）。整集无旁白的片子，新镜头写 `hold: 2`。
- 减少时要动到有内容的镜头，且 `confirm` 不等于将要删掉的那几个 id：409 `SHOTS_HAVE_CONTENT`，`detail.shots:[{id, no, title, blank}]`（`no` 是第几个镜头），什么都不改。调用方确认后把这些 id 原样放进 `confirm` 再调一次。
- 回收站：`data/video-studio/trash/shots/<时间>-<分集>/`，`deleted.json` 记镜头说明、台词和原位置，渲染结果目录一起移过去。场景代码文件不动，由 `codeSync` 提醒更新；没有画面代码的分集不设 `codeSync`。
- 新镜头不会用到还有画面代码文件的旧编号，新台词不会用到配音清单里还有的旧编号。
- 镜头名称：没自己起名时 `storyboard.json` 里存空，读取时用第一句字幕的开头（中文 14 字、英文 32 字符）；还是占位句时显示“新镜头 / New shot”。只改名称不让已出的结果过期。
- 任意相邻两个镜头都能上移、下移、合并。
- Storyboard 不再返回 `segments`、`template`、`missingSegments`、`shots[].segment`；EpisodeStatus 不再返回 `template`；`GET /overview` 不再返回 `segments`、`templates`。Shot 字段 `blank`：台词还是占位句、没写画面、没批注、没出过结果。刚加的镜头还不在时间线里，`start` 等于 `end`，页面显示“时长待定”。素材影响范围的引用带 `no`（第几个镜头）。

**以前的分集**（`script.template` 不是 `shots`）：画面代码按段落名取时刻（如 `S.question.start`），所以脚本和 `storyboard.json` 内部仍留着原来的段落，页面和接口都不显示。段落必须按顺序取自原模板，可以少几段，不能乱序、重复或为空。在旧段落交界处移动镜头时，两个位置的段落归属不变，只是镜头对调。分镜文件首次读取时升级为 `version: 2`：去掉“问题 1：”这类自动前缀，只改名称。

错误码：`INVALID_SHOT_COUNT` 400、`INVALID_SHOTS` 400、`INVALID_MOVE` 400、`SHOT_NOT_FOUND` 404、`LAST_SHOT` 409（至少留一个镜头）、`SHOTS_HAVE_CONTENT` 409、`STORYBOARD_BUSY` 409。`SEGMENT_NOT_FOUND` 停用。

MCP：`video_episode_create {shots?}`、`video_shot_add {after?|before?}`、`video_shot_delete`。`video_templates_list`、`video_template_save` 停用。

## 自动保存与“改回原样就恢复”（2026-12-21，TASK-20261221-003）

没有新接口。页面改成自动保存后，误改一下也会存进来，所以后端补了三条规则：

- 镜头内容（台词、字幕、画面、机位、角色、素材）改过又改回某一版已出结果时的样子：修订号回到那一版，各级别恢复成原来的 ready / approved。`storyboard.json` 的 `shots[].seen:[{revision, key}]` 记着有结果的那几版内容的指纹，接口不返回。
- 恢复只看原因为 `edited`、`timeline`、`subtitles`、`style`，且记着原状态 `was` 的级别，读取时重新核对指纹，一致才恢复。原因为 `upstream`（上一级重做过）、渲染失败或中断的不恢复；代码变化仍走“复查画面”。
- 成片：全部正式版都恢复且没有更新过时，成片恢复 ready。拆分、合并、移动、增删镜头或台词、重新划分镜头、重渲过任一级之后，成片必须重新合成，不会恢复。
- `PUT /episodes/:id/script` 和其他写脚本的接口：内容没变不写文件；改回排时间线时的内容，时间线不再算过期（这条记录只在内存里，重启后最多多排一次时间线）。
- `POST /storyboards/:id/reset` 之后修订号接着往上走，不再从 1 开始。

## 不写死的选项：角色、机位、观众、时长、片头（2026-12-21，TASK-20261221-004）

用户要求：“出场角色 这里也要修改，还有很多其他地方，你都写死了，这样不行，整体修改一下”。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| GET /options | – | `{cast, cameras, audiences, voices, series}`，都是字符串数组：已有分集里用过的内容，用得多的在前。只作输入建议，不限制可填的内容 |
| POST /storyboards/:id/cast/apply | `{}` | Storyboard。把全部镜头的角色改成本集角色；角色变了的镜头结果变 stale。渲染中 409 `STORYBOARD_BUSY` |

- **角色**：`cast` 每项是素材库里任意素材的名字，或还没建模的角色的名字（1–31 字符，不能含引号、尖括号、花括号、反斜杠、控制字符，不能以 `_` 开头），最多 20 个。不合规的项丢掉，不报错。台词的 `speaker` 和 `voices` 的键用同一规则。`assets` 里 `state:'new'` 的也可以先写名字。接口原样存、原样返回；页面和 AI 按素材名、再按显示名对上素材库，对不上的显示“待新建”。
- **本集角色** `brief.cast`：新加的镜头和还空白的镜头用它。写过内容的镜头不跟着变，要变用 `cast/apply`。以前的分集没存过时，取全部镜头角色的合集。
- **机位** `camera`：任意文字，最多 40 字，可以为空。
- **观众、时长**：可以为空 / 0（不限）。
- **片头** `intro:{name, total, episode, seconds, gap}`：系列名称（≤20，空 = 不显示）、本季集数（0–60，进度点个数，0 = 不画）、第几集（0–999）、片头秒数（0–30，0 = 没有片头）、句间停顿秒数（0–10）。写进 `script.json` 的 `series / episode / intro / gap`；已有时间线时马上重排。不合规 400 `INVALID_INTRO` 或 `INVALID_SCRIPT`，整个请求都不保存。片头改了，受影响的结果变 stale（原因 `intro`，时间变了的是 `timeline`）；改回原样恢复。
- 脚本里没有 `series` 的（以前的 21 集）用渲染服务的默认值“计算机素养课 / 8”，画面不变。
- **新建分集**默认空白：没有角色、机位、画面说明、观众、系列名称。`like` 给一个已有分集 id 时，沿用它的风格、片头（系列名称、集数总数、片头秒数）、停顿、字幕设置、语言、观众、时长和角色；`brief` 里给的优先。`like` 不存在时 404 `EPISODE_NOT_FOUND`，什么都不建。音色总是用默认音色。
- `PUT /storyboards/:id/shots`：已有镜头没给 `camera`、`cast` 时保持原样；新镜头用本集角色。
- `POST /storyboards/:id/reset` 保留大纲。
- 分镜文件首次读取时升级为 `version: 3`：没出过任何结果、画面说明仍是以前自动填的“机器人和孩子在教室里；配合台词做动作，关键词用字卡强调。”的镜头，画面说明清空。出过结果的不动。

MCP：`video_studio_options`（只读）、`video_storyboard_apply_cast`；`video_episode_create` 增加 `like`、`brief`；`video_storyboard_save_brief` 各项改为可选并增加 `cast`、`intro`。

## 镜头里的外部素材（2026-12-21，TASK-20261221-005）

用户要求：“道具和其他素材 部分加入一个外部素材，允许我导入一些其他的素材进去，方便我设计。不单只打开建模素材库”。

- 镜头的 `assets` 增加 `state:'media'`：`{name:'<media/ 里的文件名>', label:'<文件名>', state:'media'}`，指向本集的外部素材。建模素材和外部素材同名互不影响；素材影响范围、重做旧视频只看建模素材。
- 保存时只记文件名，改外部素材的名称、备注不影响镜头结果。挂上、取下和其他素材一样：已出的结果变 stale（`edited`），改回原样会恢复。
- 挂一个不存在的文件：404 `MEDIA_NOT_FOUND`，什么都不改。已经挂着、后来文件被删的可以留着，其他内容照常保存。文件名不合规的项丢掉，不报错。
- 读分镜时，挂着外部素材的镜头多一个只读字段 `media:[{name, label, kind, note, path}]`；文件已不在的是 `{name, missing:true}`。
- `PUT /storyboards/:id/shots`（整体重新划分）：已有镜头没给 `assets` 时，外部素材留着；给了就以给的为准。拆分时两个镜头都带着，合并时去重。

| 方法 地址 | 输入 | 成功输出 / 说明 |
|---|---|---|
| GET /episodes/:id/media/:name/thumb | – | 缩略图，最长边 640：JPEG（照片、视频的一帧）或 PNG（可能带透明的）。HEIC、SVG 用 macOS 自带的 `sips`，其他系统上这两种没有缩略图。存在 `.cache/video-studio/media-thumbs/`，丢了会重新生成；同时最多做 3 张。没有或读不出时 404 `MEDIA_NO_THUMB`，页面显示类型图标 |

MediaItem 增加 `thumb`（缩略图地址，没有时 null）；`GET /episodes/:id/media` 的每项增加 `usedBy:[镜头 id]`。MCP：`video_shot_save`、`video_storyboard_save_shots` 的 `assets` 接受 `state:'media'`。只追加字段和接口，v1 不变。
