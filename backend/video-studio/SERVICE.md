# video-studio 服务说明

- 任务：TASK-20261207-002，Claude Code。状态：实现与自检完成，人工验收未进行。
- 职责：教学视频的分集管理与出片编排。管理分集脚本，从配音清单生成时间线，按 配音 → 时间线 → 渲染 → 合成 → 校验 调度其他三个服务，并对外提供成片与字幕下载。它是前端唯一访问的视频服务，由 agent-runtime 的 `/api/video/*` 同源代理转发（`backend/agent-runtime/video-proxy.mjs`）。
- 不负责：三维渲染（video-render）、语音合成和 API Key（video-voice）、ffmpeg 合成与校验（video-compose）、分集画面代码的编写（由 Agent 按 `.agents/skills/teaching-video-episode` 完成）。

## 结构

```text
server.mjs            HTTP 路由
lib/episodes.mjs      分集目录、脚本校验/保存、样例种子、状态汇总、新建分集的默认音色（2026-12-17）
lib/timeline.mjs      脚本 + 配音清单 → timeline.json（字幕切分、片头；旧分集还有段落）
lib/pipeline.mjs      出片流水线，轮询对端任务并转发日志
lib/storyboard.mjs    分镜（02 分镜处理页，原剪辑页）：镜头划分、指纹与过期判断、按镜头逐级渲染、合成、素材影响范围
lib/groups.mjs        分集分组（2026-12-11，TASK-20261211-006）：用户自建分组的增删改与移入移出，只写 episode-groups.json
lib/music.mjs         全局配乐库与每集配乐（bgm.json）；2026-12-17 起带用量 usedBy，可把没在用的曲子移到回收站
lib/media.mjs         外部素材（2026-12-17，TASK-20261217-001）：每集导入的实拍视频、照片、录音或其他文件的导入、列表、预览、名称备注、删除；缩略图（2026-12-21，用 ffmpeg，HEIC/SVG 用 macOS 自带的 sips，存 `.cache/video-studio/media-thumbs/`）；镜头按文件名引用
samples/ep01/         第 1 集样例（只含脚本；生成的配音和配乐不随包分发，见 SAMPLE-MEDIA.md），首次启动复制到 data/
```

共享契约：`contracts/video-episode.mjs`（只有镜头的脚本格式、旧分集的段落、画幅、数据布局、脚本校验）、`contracts/video-service.mjs`（HTTP、日志、任务、对端调用）。

## 启动与停止

由 Saplingagent 运行管理器自动发现 `server.mjs` 并注入 `PORT`/`SEED_VIDEO_STUDIO_PORT`；单独调试：`node backend/video-studio/server.mjs`（默认 127.0.0.1:4510）。健康检查 `GET /health`。SIGTERM 停止。只绑定 127.0.0.1。

## 依赖服务

| 服务 | 用途 | 地址来源 |
|---|---|---|
| video-voice | 配音任务、配音设置转发 | `SEED_VIDEO_VOICE_PORT` |
| video-render | 渲染、抽帧、编排检查、一致性校验 | `SEED_VIDEO_RENDER_PORT` |
| video-compose | 合成、校验 | `SEED_VIDEO_COMPOSE_PORT` |
| voice-clone | 声音克隆页的 `/voice-clone/*` 原样转发、`?peer=voice-clone` 任务查询（2026-12-16） | `SEED_VOICE_CLONE_PORT` |

没有第三方 npm 依赖；Node ≥20（项目运行时 24.21.0）。

## 数据

`data/video-studio/episodes/<id>/`：script.json、audio/、manifest.json、bgm/、bgm.json、timeline.json、timeline-stills.json（2026-12-17，TASK-20261217-004：静帧草稿时间线，不带字幕，没配好的句子按字数估算时长；只给静帧用，不影响 timeline.json）、render/<format>/、stills/（整集抽帧预览；每个画幅的最近一批记在 `stills/preview-<画幅>.json`，2026-12-11）、out/<format>/、storyboard.json、shots/<镜头>/（静帧、预览、正式片段）、shots/compose/<format>/segments.json。全局配乐库 `data/video-studio/music/`（2026-12-09，所有分集共用，配乐页拖入导入，单个不超过 300 MB；第一次读取配乐页时从各集 `bgm/` 复制曲目进来）。该目录被 Git 忽略。用户内容（脚本、成片）是业务数据，不是凭据。任务记录落盘在 `data/video-studio/jobs.json`（2026-12-09，最多 80 条）：服务重启后仍可查询，重启前还在运行的标为 interrupted，页面提示“重新开始”；已渲染分段可以续传。合成成功时写 `out/<画幅>/compose-source.json` 记下成片来自哪条流程。分集分组（2026-12-11）存在 `data/video-studio/episode-groups.json`（第 2 版 `{version:2, groups:[{id, name, episodes, createdAt, updatedAt}], ungrouped:[…]}`，数组顺序就是列表显示顺序；第 1 版文件读入时组内按 id 排序；一个分集最多属于一个分组），只影响列表组织，不写分集目录；文件读不出来时按没有分组显示，下次写入前把坏文件改名为 `episode-groups.json.broken-<时间戳>` 留底；分集已不存在的记录保留但不输出。镜头编辑与审阅（2026-12-09）：审阅批注截图存在 `shots/<镜头>/notes/<id>.jpg`；重渲前的上一版结果存在 `shots/<镜头>/prev/<级别>/`，用于对比（每级只留一版）；拆分、合并、移动、增删台词同时改写 script.json 和 storyboard.json。同一集同一时间只允许一个出片或分镜任务（EPISODE_BUSY）；服务重启打断的分镜渲染在下次读取时标为 interrupted。分集改名与删除（2026-12-11，TASK-20261211-008）：改名只改 script.json 的 `title`（时间线原来是新的就同时改 timeline.json 的 `title`）；删除不是永久删除，整集移到回收站 `data/video-studio/trash/episodes/<时间>-<id>/`（`data/` 原分集目录，`scene/` 由 video-render 移来的场景代码，`deleted.json` 写了怎么放回），并记进 `data/video-studio/deleted-episodes.json`（最多 500 条；`seedSamples` 据此不再放回删过的示例分集）。回收站不会自动清空，需要时由用户手动删除。

删除镜头（2026-12-21，TASK-20261221-001）：镜头说明、台词和渲染结果移到 `data/video-studio/trash/shots/<时间>-<分集>/`（`deleted.json` + 各镜头的结果目录），空白镜头不留底；场景代码文件不动。不会自动清空。

外部素材、默认音色、配乐库删除（2026-12-17，TASK-20261217-001）：每集的外部素材原样存在 `data/video-studio/episodes/<id>/media/`（任何类型，单个最多 8 GB；名称、备注和 ffprobe 读出的时长尺寸在同目录 `index.json`；手动放进来的文件下次列出时自动登记；上传中的临时文件是 `.upload-<uuid>`，中断即删）。删除外部素材移到 `data/video-studio/trash/media/<时间>-<分集>-<文件名>`（同名 `.json` 记原位置和备注）；配乐库删除移到 `data/video-studio/trash/music/<时间>-<文件>`，有分集的 `bgm.json`/`bgm.chain.json` 在用时拒绝。新建分集的默认音色存在 `data/video-studio/voice-default.json`（没有这个文件就用内置音色），只影响以后新建的分集。渲染流程暂不读外部素材。ffprobe 与 ffmpeg 一起安装（已有依赖，不新增）。

## 日志

`logs/video-studio/video-studio-YYYY-MM-DD.log`，JSON 行，info/warn/error，保留 30 天并在启动时清理。不记录脚本全文和密钥。

接口：CONTRACT.md；部署与回滚：DEPLOY.md；来源：REFERENCES.md；交接：ai-tasks/TASK-20261207-002.md。
