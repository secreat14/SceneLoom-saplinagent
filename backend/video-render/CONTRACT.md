# video-render HTTP 契约 v1

2026-12-07，TASK-20261207-002。本机回环，只由 video-studio 调用。错误格式 `{error:{service:'video-render', code, message, detail?}}`。

| 方法 地址 | 输入 | 成功输出 |
|---|---|---|
| GET /health | – | `{ready:true, service:'video-render'}` |
| GET /info | – | `{episodes:[有代码的分集 ID], formats, browser:{channel, gpu}, series:{name, total}, sceneHash, sceneHashes}`。series：脚本没写系列名称时用的默认值（2026-12-21，TASK-20261221-004）。sceneHash：scene/ 全部源码的指纹；sceneHashes：`{<分集>:{base, shots:{<镜头 id>:hash}}}`，只含拆成镜头文件的分集，base 是外壳与分集目录以外全部源码（不含镜头文件和别的集）。分镜用它们判断镜头是否需要重做 |
| GET /episodes/:id/code?shot= | 可选 shot | `{path, code, kind:'shots'\|'single', entry, shot, shots:{<镜头 id>:path}}`：分集场景代码（只读）。镜头文件分集带 shot 时返回该镜头文件（shot 为其 id），否则返回外壳/单文件（shot 为 null） |
| POST /jobs/clip | `{episode, timelineFile, outDir, format, level:'preview'\|'final', from, to, style?, bedFile?, audioOnly?}`（bedFile：整集配乐铺底，data/video-studio 内路径；audioOnly：`<level>.video.mp4` 已在时只重新混音，不重渲画面，文件不在返回 CLIP_VIDEO_MISSING） | 202 Job；渲染 [from, to) 帧。预览 480p、隔帧（15fps）、crf 23；正式与整集同规格（30fps、crf 12）。产物 `<outDir>/<level>.video.mp4`（只有画面）和 `<level>.mp4`（审阅用：该时段旁白，按成片同样统一响度到 -16 LUFS，再叠加铺底的同一段时间）；result `{video, review, width, height, fps, from, to, start, end, audioOnly}` |
| POST /lint | `{episode}` | `{ok, results:[{name, ok, detail}]}`（结构关，毫秒级） |
| POST /episodes/:id/trash | `{to:'trash/episodes/<目录>/scene'}`（相对 data/video-studio/，前缀是共享契约 `EPISODE_TRASH_DIR`，目录必须还不存在） | `{episode, moved:[backend/video-render/scene/episodes/… 路径], to}`。2026-12-11（TASK-20261211-008）：只由 video-studio 删除分集时调用，把这一集的场景代码（`<id>/` 文件夹和/或 `<id>.js`）移到回收站，不是永久删除；没有代码时 `moved` 为空。这一集有渲染任务在跑时 409 `EPISODE_BUSY`；`to` 不合规 400、已存在 409 `INVALID_PATH`。分集注册表下次打包时按现有目录重新生成；别的集的镜头指纹不受影响（只有单文件分集用到的全量指纹会变） |
| POST /jobs/render | `{episode, timelineFile, outDir, format, segmentSeconds?}` | 202 Job；progress `{frame, frames, segment, segments, msPerFrame}` |
| POST /jobs/stills | `{episode, timelineFile, outDir, format, times:[1–24 个秒数], scale?, index?, meta?}` | 202 Job；result `{files:[文件名]}`。可选 `index`（小写字母开头的 `.json` 文件名）：全部出完后在 outDir 写 `{...meta, format, times, files, width, height, at}`（先写临时文件再改名）；`meta` 为不超过 4 KB 的对象。格式不对返回 400 `INVALID_INDEX`（2026-12-11，TASK-20261211-010） |
| POST /jobs/check | `{updateLock?:boolean, pixel?:boolean}` | 202 Job；result `{ok, passed, total, results}` |
| GET /jobs/:id · POST /jobs/:id/cancel | – | Job |
| GET /style/default | – | `{style}`：默认风格 classroom-warm 的完整取值（风格库以此为根） |
| GET /assets | – | `{assets:[{name,label,className,file,bytes}], files:[{file,bytes,registered}], groups}` |
| GET /pack | – | 模型包 `{schemaVersion:1, groups:{assets,series,style,episodes,lock}, hashes, packHash}` |
| PUT /pack | `{pack, groups?}`（≤16 MiB） | `{restored:[分组], packHash}`；渲染或校验进行中返回 409 `RENDER_BUSY`；打包失败时自动回滚，返回 `RESTORE_BROKEN` |
| GET /assets/sources | – | 每个素材源文件的指纹（不含内容）：`{assets:{<name>:{file,sha256,bytes,lock,shared}}}`（2026-12-11，素材快照自动保存用） |
| GET /assets/:name/source | – | `{name,label,file,content,sha256,bytes,lock,shared}`；`lock` 是 assets.lock.json 里它的指纹，`shared` 是同一源文件里的其他素材 |
| PUT /assets/:name/source | `{content, file?, lock?}`（≤2 MiB） | `{name,file,sha256}`；只写这个素材的源文件（`file` 必须是它现在的源文件，否则 409 `ASSET_FILE_MOVED`），给了 `lock` 时同时写回指纹基线里它的一项；任何渲染、静帧、片段、校验、缩略图任务进行中返回 409 `RENDER_BUSY`；打包失败自动撤回，422 `RESTORE_BROKEN` |
| POST /jobs/thumbnails | `{outDir, style?, size?, names?}` | 202 Job；result `{thumbs:[{name,file,sha256}]}` |

`/jobs/render` 和 `/jobs/stills` 接受可选的 `style`（完整风格取值），render 还接受 `styleName`。风格会写进 `segments.json`，风格变了就重渲全部分段。

## 场景页面契约（scene/engine/entry.js）

`window.__init(episodeId, width, height, timeline, opt)` → 构建场景；`window.__frameData(i, type, quality)` → 第 i 帧图像（dataURL，已叠加字幕）；`window.__episodes`；以及一致性校验用的 `__assetNames/__assetFrame/__assetView/__modelSheet/__frameCrop`。分集模块必须导出 `build(stage, timeline)`，返回 `{update(t), duration, fps}`。编写规则见 `.agents/skills/teaching-video-episode/SKILL.md`，检查规则见 `lib/check.mjs` 的 RULES。

## 错误码

| code | 处理 |
|---|---|
| EPISODE_NOT_FOUND | 该集还没有画面代码，让 Agent 编排 |
| INVALID_FORMAT / INVALID_TIMES / INVALID_PATH / INVALID_JSON / BODY_TOO_LARGE | 调用错误 |
| BROWSER_UNAVAILABLE（任务 error.code） | message 原样显示；需要安装 Chrome，或运行 `npx playwright install chromium` |
| FFMPEG_UNAVAILABLE（任务 error.code，2026-12-11） | 无法启动 ffmpeg（没装或 PATH 里找不到）。只让这个任务失败，服务继续运行；各视频服务启动时会在 PATH 末尾补上 /opt/homebrew/bin、/usr/local/bin、/opt/local/bin 中存在的目录。需要安装 ffmpeg（macOS：`brew install ffmpeg`） |
| INVALID_STYLE / INVALID_PACK | 调用错误，detail 中有逐条原因 |
| RENDER_BUSY | 等渲染或校验结束 |
| RESTORE_BROKEN | 恢复后场景打包失败，已回滚 |
| INVALID_ASSET / ASSET_NOT_FOUND / ASSET_FILE_MISSING / INVALID_SOURCE | 素材名或源码无效、素材不存在 |
| ASSET_FILE_MOVED（409） | 素材已换到别的源文件，旧快照不能直接写回 |
| JOB_NOT_FOUND | 服务重启后任务丢失；已完成分段可续传 |
| EPISODE_BUSY（409，2026-12-11） | 删除分集时这一集还有渲染任务在跑；等它结束再删（video-studio 会把分集目录放回原处） |

## 分集文件形态（2026-12-08，TASK-20261208-001）

- 镜头文件：`scene/episodes/<id>/index.js`（外壳，导出 `build(stage, timeline)`）+ `scene/episodes/<id>/shots/<镜头 id>.js`（导出 `shot = {id, lines}` 和 `build(ctx)` → `{update(t)}`）。时间窗与显示规则见 `scene/engine/shots.js`，与分镜服务的镜头范围规则一致，组前后各多显示 0.5 秒。
- 单文件：`scene/episodes/<id>.js`，仍支持；同名时文件夹优先。
- 结构检查对外壳和每个镜头文件都适用；镜头文件必须导出与文件名一致的 `shot.id` 和 `build`。
- 模型包 `episodes` 分组含子目录（如 `ep01/shots/question-1.js`，最多三层）；恢复时递归镜像并清掉变空的子目录。

## 第三批：竖屏机位、按段落角色取机位、字幕样式、深色 HUD（2026-12-10，TASK-20261208-001）

- 竖屏（画面宽高比 < 1）时 `stage.setCamera` 自动换算机位：`scene/style/tokens.js` 的 `PORTRAIT_CAMERA {dolly:0.96, lift:4.5, lookDrop:0.4}`。分集代码可用 `stage.frame.aspect < 1` 自行微调。
- 机位关键帧按时间线 `segments[].role`（没有则按段落 id）取 `CAM`，未知角色用 concept。只适用于 2026-12-21 以前有段落的分集；新分集只有镜头，机位由分集外壳按镜头给（见技能 teaching-video-episode）。
- HUD 段落条的文字取时间线 `segments[].label`；竖屏放大 1.7 倍并下移。深色风格（背景亮度 < 0.25）下未激活段落用白字浅底，浅色风格不变。
- 字幕按时间线 `subtitleStyle {burn,size,position,outline,box,bilingual}` 绘制；默认设置下画面与旧版逐像素一致。`burn:false` 时不画字幕。双语时第二行取 `text2`；英文按单词换行。
- 结构检查（`lib/check.mjs`）：只有镜头的分集（`template: 'shots'`，2026-12-21，TASK-20261221-002）检查时间线只有一项，且外壳在 `createHud` 之后关掉段落条（`stage.hud.children.at(-1).children[0].visible = false;`），否则画面左上角会留一个空牌子。以前的分集：内置模板按段落顺序检查，可以少几段；自定义模板只要求每段有 label 和 role。

### 第三批复查修复（2026-12-10，TASK-20261208-001）

- 整集分段渲染：`segments.json` 记录时间线内容指纹 `timeline`；帧数、风格或指纹任一不同就作废旧分段重新渲染（之前改字幕设置后会沿用旧画面）。
- HUD：时间线 `lang === 'en'` 时段落条用 `segments[].labelEn`。

### 一个素材一个文件、单素材源码读写（2026-12-11，TASK-20261208-001）

- `scene/assets/` 每个注册素材一个文件（`monitor.js`、`keyboard.js` … `hand.js`、`switch.js`、`cup.js`、`chopstick.js`），由 `computer.js`、`props.js`、`refraction.js` 拆出，类代码不变；`props.js` 只保留通用构件（不是注册资产）。拆分不改变画面（复查逐帧一致）。
- 新增 `GET /assets/sources`、`GET/PUT /assets/:name/source`，供 video-library 的素材快照使用。
- 资产目录里，注册表直接 import 的文件（含 `props.js`）都算已登记。

## 系列名称、片头和角色按分集来（2026-12-21，TASK-20261221-004）

- 时间线带 `series:{name, total}` 时，打包生成的注册表在构建这一集之前把它写进共用的 `SERIES`（片头卡和右上角进度点从这里取），没带时用 `scene/style/tokens.js` 的默认值。`scene/` 源码没有改，已有分集的画面逐字节不变（ep01、ep02 共 5 帧，新旧代码对比）。
- 片头时长取 `timeline.segments[0].start`，0 = 没有片头。
- 结构检查：不再要求每集都用 `series/hosts.js` 和 `makeAssets`。只有用到机器人（robot）或孩子（kid）的分集要用 `createHosts`，不能用 `makeAssets` 造这两个；没有片头的分集不要求 `series/intro.js`；片头长度和脚本里的设置比（脚本比时间线新时跳过）。
- 跨集“片头主角像素一致”只比较真的调用了 `createHosts`、片头又是默认长度的分集。以前会把全屏 2D 分集也算进去，结果总是不一致。
