---
name: teaching-video-studio
description: Operate the teaching-video studio through its MCP video_* tools — produce episodes, edit an episode as a storyboard (02 分镜处理：分镜大纲、逐个镜头修改、配音选音色、静帧→预览→正式逐级渲染、合成成片), manage an episode's external media (外部素材：用户导入的实拍视频、照片、录音或其他文件), create or tune visual styles (素材库→风格素材：配色、灯光、字体、字幕), archive/compare/restore all modeled assets (素材库→模型素材：缩略图、快照、恢复), manage the shared music library and the default voice for new episodes (素材库→音乐素材、音色素材), organise the episode list into user-made groups (分集分组), and rename or delete an episode when the user asks (分集改名、删除). Use for requests like "给第 2 集生成分镜大纲", "把镜头 concept-2 换成特写", "风扇这个素材改成蓝色，看看影响哪些镜头", "做一个深色风格并用在 ep02", "保存当前全部建模素材", "恢复昨天的角色模型", "把 cs02–cs08 放进一个叫计算机素养课的分组", "把 ep09 改名为光的反射", "ep03 改用我的克隆音色", "我导入的实拍视频怎么放进第 2 个镜头". For writing an episode's scene code use teaching-video-episode instead.
---

# ai视频工作台：用 MCP 操作出片、分镜剪辑、风格和素材

工作台的每个接口都有对应的 `video_*` MCP 工具。工具会经 agent-runtime 的 `/api/video` 调用 video-studio，与界面走同一条路径，所以界面上能做的事这里都能做，反过来也一样。

页面（2026-12-17 起）：顶部是“01 全局预览”（原“出片/整集出片”页，整集一次出片、下载、配音 Key 设置）、“02 分镜处理”（原“剪辑”页）和“素材库”。素材库有二级分页：模型素材、音乐素材、音色素材（声音克隆在这里）、风格素材。02 分镜处理左侧分页是：镜头、配乐、字幕、外部素材。用户说“出片页”“剪辑页”时指的就是 01 和 02。

动手前先调用 `video_overview`，看清分集、风格，以及服务是否在线（渲染浏览器、ffmpeg、配音是否已配置）。接口细节见 `backend/video-studio/CONTRACT.md` 与 `backend/video-library/CONTRACT.md`。

## 任务（job）

出片、分镜渲染与合成、抽帧、校验、缩略图都是异步任务。

- 启动后会返回 `{id, state:'running', peer?}`。
- 用 `video_job_get {jobId, peer, waitSeconds:60}` 等待，`peer` 必须与启动时返回的一致。出片（pipeline）和分镜（storyboard）任务没有 peer。
- 只有 `state:'done'` 才算成功。`failed` 时把 `error.message` 和 `log` 最后几行如实告诉用户。
- 整集渲染要几分钟。需要多次调用 `video_job_get`，不要假装已完成。

## 1. 出片

1. `video_episode_get` 读脚本和状态。改旁白用 `video_episode_save_script`：先读出完整脚本，只改需要改的字段，校验失败时会返回 `detail.errors`。
2. `video_episode_run {id, format:'landscape'|'portrait', steps}`。
   - 配音（voice）使用用户自己的 MiniMax Key，可能产生费用。
   - Key 没配时，让用户在“01 全局预览”页的配音设置里填写。MCP 不能写入或删除 Key。
3. 出片完成后，`verify` 步骤会给出 13 项校验结果。成片位置用 `video_episode_file` 获取，只返回路径和地址，不传二进制。

## 2. 02 分镜处理 = 分镜工作流（一次改一个镜头，逐级渲染，再出成片）

02 分镜处理页和这些工具操作同一份 `episodes/<id>/storyboard.json`。台词仍以 `script.json` 为准，镜头只记录台词 id。

1. 看现状：`video_storyboard_get {id}`。
   - 首次读取会按脚本生成分镜：2–3 句一个镜头，占位句一句一个镜头。
   - 每个镜头有台词、画面描述、机位、出场角色、素材（`library` 库里已有 / `new` 待新建 / `media` 用户挂的外部素材），以及 `stills / preview / final` 三级状态：todo、rendering、ready（待审）、approved、stale（需重做，`reason` 说明原因）。
2. 生成分镜大纲（用户在页面上点"让 AI 生成分镜大纲"时）：
   1. 按 brief 写好台词，用 `video_episode_save_script` 保存。一集只有镜头、不分段：全部台词按顺序放在 `segments` 仅有的一项（id 为 `shot`）里，不要加“问题 / 概念 / 总结”这类段落。用户给了镜头数时正好写这么多个镜头，不要自己增减。
   2. 用 `video_storyboard_save_shots` 保存镜头划分：全部镜头的 `lineIds` 依次拼起来必须正好是脚本台词顺序；每个镜头起一个写明讲什么的名称。
   3. 角色用 brief 里的 `cast`；用户没指定时按内容决定，**不要默认用机器人和孩子**，也可以没有角色。素材库里任何素材都能当角色，还没做的先写名字（如“老师”）。观众、时长（0 = 不限）、机位都是用户随手写的，没写就按内容定；想看以前用过哪些，调 `video_studio_options`。
   4. 先看镜头上有没有用户挂的外部素材（`state:'media'`，见第 18 条），有就用在那个镜头里并保留。角色和道具先用 `video_assets_catalog` 在库里找；没有的道具标 `state:'new'`，按 teaching-video-episode 技能在 `scene/assets/` 建模并注册（一个素材一个文件 `scene/assets/<素材名>.js`），然后改回 `library`，并把镜头和 brief 里角色的名字换成新素材名。
   5. 按镜头编排场景代码：外壳 `scene/episodes/<id>/index.js` + 每个镜头一个 `shots/<镜头 id>.js`（teaching-video-episode 技能）。
   6. 用 `video_storyboard_render_level {level:'stills'}` 出全部静帧，再请用户审。静帧是画面草稿：不配音、不带字幕、不扣费，时长按字数估算；不要为了出静帧先配音。
3. 改一个镜头（用户点"让 AI 重做这个镜头"时，只动这一个镜头）：
   1. `video_shot_code` 取这个镜头的文件（`kind:'shot'`，全文）只改这个文件；单文件分集返回帧范围和相关代码行（`kind:'excerpt'`）。
   2. `video_shot_save` 保存台词、画面描述、机位、角色、素材。内容变了会提高修订号，已出的级别变成需重做。
   3. `video_shot_render {level:'stills'}`，只重出这个镜头。
4. 逐级渲染：
   - 预览（480p、15fps）要静帧已通过，正式（1080p、30fps）要预览已通过，否则返回 `STILLS_NOT_APPROVED` / `PREVIEW_NOT_APPROVED`。
   - 静帧（2026-12-17 起）只看画面：不配音、不画字幕，时长用草稿时间线（没配好的句子按字数估算）。换音色、改语速情绪、改字幕设置都不会让静帧需重做；改镜头内容、场景代码、风格才会。
   - 预览、正式带配音和字幕，用来精细调整：渲染前会给还没配好的句子自动补配音（克隆音色免费；MiniMax 用用户的 Key，可能产生费用），时间线自动重排。
   - 场景指纹按镜头算：改一个镜头文件只让它和前后相邻镜头标成 `code` 需重做；改外壳、素材、全季模块、风格源码会让整集都需重做。改代码前先告诉用户影响范围。
5. 审核：`video_shot_approve` / `video_storyboard_approve_level` 记录的是用户的审核决定，只在用户明确说"通过"时调用。AI 自己看过图，不等于用户通过。
6. 声音：镜头只管台词、配音（`lines[].audio`）和素材；配乐按整集管理（02 分镜处理左侧“配乐”分页，或分集的 `bgm.json`），镜头里不再有配乐段。预览/正式的试听片段已混入旁白和配乐，音量与成片一致。配乐全集统一：`bgm.json` 写 `track:{file, from?, to?, loop_from?}`（file 用 `music/<文件>` 指全局配乐库 `data/video-studio/music/`，所有分集共用；长曲子用 from 选从第几秒开始，长度自动等于成片），整集只用这一首，不够长就交叉淡化循环（loop_from 跳过安静的前奏，避免接缝音量下陷）；旧的多段 `segments` 写法会在镜头之间换曲，不要再用。换配乐改分集目录的 `bgm.json`（新曲子放进 `data/video-studio/music/`），然后 `video_storyboard_remix_audio` 只重新混音，不重渲画面、不改审核状态。
7. 合成：所有镜头的正式版都通过后，`video_storyboard_compose`。它会拼接各镜头正式版、混旁白和配乐、做成片校验（有配乐时 14 项，含字幕烧录像素抽查），并写 `out/<画幅>/<id>_<画幅>.mp4`，会覆盖这一集这个画幅原来的成片。
8. 改共享素材（素材库里点"让 AI 修改"，2026-12-11 起）：
   1. `video_asset_impact {name}` 列出用到它的分集和镜头，先告诉用户。
   2. 页面已经给这个素材存了修改前的快照；没有就先 `video_asset_snapshot_save {name}`。只改它自己的文件 `scene/assets/<素材名>.js`，不要改别的素材。
   3. 改完 `video_episode_lint` 检查用到它的分集，`video_assets_thumbnails` 更新缩略图，用读图工具看过再汇报。
   4. 用户的要求里写了自动重做旧视频（页面勾选“自动重做旧视频”）时，最后调用一次 `video_asset_redo {name}`，用 `video_job_get` 等它完成，汇报哪些镜头变了、哪些集重新合成。它会复查每一集：画面没变的恢复原状态；变了的按原级别重渲并沿用原审核状态；原来合成过的重新合成；只在本机渲染，不配音。没写就不要渲染或重做旧视频。
9. 重新生成：`video_storyboard_reset` 会丢掉镜头修改和渲染状态，只在用户明确要求时使用。
10. 新建和增减镜头（2026-12-21）：`video_episode_create {id, title, shots}` 建一集，`shots` 是用户要的镜头数（不给是 5 个空白镜头），`episode` 是片头上的第几集，不是镜头数，一般不填、自动排。新分集是空白的：没有角色、机位、观众、系列名称。用户说“和第 X 集一样”时加 `like: '<分集 id>'`，沿用它的风格、片头、停顿、字幕设置、观众、时长和角色；用户已经说清的内容放进 `brief`。
    本集角色、观众、时长、片头（系列名称、第几集、本季集数、片头秒数、句间停顿）用 `video_storyboard_save_brief` 改，没给的项保持原样；片头改了，相关结果要重做，改回原样会恢复。`video_storyboard_apply_cast` 把本集角色用到全部镜头，只在用户要求时用。
    没有教学结构、模板这些设置了。之后用 `video_shot_add {after | before}` / `video_shot_delete` 增减（删除只在用户明确要求时用，内容移到回收站），返回里有 `codeSync` 时接着更新画面代码。2026-12-21 以前建的分集，脚本里仍有几段（画面代码靠它取时刻），保存脚本时保持原来的段落 id 和顺序；页面和对用户说的话里都只讲“第几个镜头”。
11. 画幅：`video_storyboard_set_format {format:'portrait'}` 切到竖屏，两种画幅共用镜头和台词，各自渲染、审核、合成；竖屏机位由公共代码自动换算。
12. 字幕：`video_storyboard_set_subtitles` 改字号、位置、描边、底条、双语、是否烧录（不烧录时成片带可开关的字幕轨）。双语的第二行用 `video_shot_save` 的 `lines[].sub2`。成片目录同时有 SRT 和 VTT。
13. 复查画面：改了引擎、全季模块或素材后，整集结果都会标成 `code` 需重做。先 `video_storyboard_recheck`：逐帧比对，画面没变的恢复原来的状态（已通过的仍是已通过），变了的才需要重做；告诉用户复查结果。
14. 一键生成整集：用户在 02 分镜处理页点“一键生成整集”时，会发来一段从台词到静帧的完整要求；按顺序做，每步做完再下一步。2026-12-17 起这一流程不配音：静帧是不带配音和字幕的画面草稿，不扣费；配音留到用户渲染预览时再做（那时 MiniMax 音色要先确认扣费）。
15. 分集分组（2026-12-11）：用户在“01 全局预览”页左侧列表和“02 分镜处理”页的分集选择里可以检索（编号、中英文标题），也可以自建分组来定位分集。一个分集最多属于一个分组，没分组的显示在“未分组”。用户让你整理分集时（如“把 cs02–cs08 放进一个叫计算机素养课的分组”）：
   1. `video_episode_groups_list` 先看已有分组（`video_overview` 也带 `episodeGroups`），同名分组不能再建（不分大小写）。
   2. `video_episode_group_create {name, episodes?}` 新建并移入；`video_episode_group_assign {episodes, group}` 把分集移进已有分组，`group:null` 移回未分组；`video_episode_group_rename` 改名。
   3. `video_episode_group_delete` 只删分组，里面的分集回到未分组；删前先和用户确认。
   4. 调列表顺序（用户也可以在页面上拖动）：`video_episode_group_move {episodes, group, before}` 把分集放到某个分集前面（`before` 省略为放到末尾，`group:null` 为未分组）；`video_episode_groups_order {groups}` 给出全部分组 id 的新顺序。顺序只影响列表，不改脚本里的集数。
   分组名是用户自己的标签，只在用户要求时创建或改名。分组只写 `data/video-studio/episode-groups.json`，不改分集 id、脚本、分镜和审核状态。页面每 10 秒刷新一次分组。
16. 分集改名和删除（2026-12-11）：用户在分集右边的 ⋯ 菜单里可以自己改名、删除。用户让你做时：
   1. 改名：`video_episode_rename {episode, title}` 只改脚本标题（1–40 字），分集 id、集数、台词不变。时间线原来是新的就一起改，下次渲染片头用新名字；已出的静帧、片段、成片里还是旧名字，要重出开头的镜头。
   2. 删除：`video_episode_delete {episode}` 把整集（脚本、分镜与审核状态、配音、静帧、片段、成片和场景代码）移到回收站 `data/video-studio/trash/episodes/<时间>-<id>/`，不是永久删除，那里的 `deleted.json` 写了怎么放回；同时从分组里去掉。**只在用户明确说要删哪一集时用，先把 id 和标题念给用户确认**；不要为了“清理”自己删。
   3. 这一集正在渲染、出片或生成配乐时两者都返回 `EPISODE_BUSY`，等任务结束再做。
17. 配音音色（2026-12-17）：用户在 02 分镜处理 → 镜头 → 配音里用选择框选音色（克隆音色、常用音色或手填 ID）：“全集音色”一选就生效；每一句下面都有自己的音色选择框（默认“跟随”）；“一键全部切换”可把本镜头或整集都换成一个音色。每个音色旁边标“免费”（克隆）或“扣费”（MiniMax），上方一行显示下次渲染要配几句、各走哪边。用户让你换音色时：
   1. `video_storyboard_get` 读现在的 `voice`/`voices`；克隆音色的 id 是 `clone:<音色编号>`（本机生成、免费），其余是 MiniMax 音色（按字数扣费）。
   2. `video_storyboard_set_voice {id, voice?, voices?}`：`voice` 会整个替换全集音色（要带上想保留的 speed/emotion），`voices` 会整个替换角色音色表。换成 MiniMax 音色前先和用户确认扣费。
   3. 只改某一句（界面里每句的音色选择框和“角色 / 语速 / 情绪”）：`video_line_set_voice {id, line, speaker?, voice_id?, speed?, emotion?}`，设成 null 就回到跟随角色或全集。音色变了的句子下次渲染会重新配音。
   4. 一次换很多句：`video_storyboard_apply_voice {id, voice_id, lines?}`。不给 lines 是整集：全集音色换掉，同时清掉每句和各角色单独设的音色（语速、情绪保留），之后每句都用它；给 lines（比如一个镜头的句子编号）只换这几句。只改设置，不配音也不扣费；下次渲染时克隆音色免费、MiniMax 按字数扣费，换成 MiniMax 前先和用户确认。
   5. 要知道会不会扣费：`video_episode_voice_plan {id}`（只读，不调用付费接口）返回下次渲染要配的句数 `todo`，其中 `clone`（克隆音色，免费）和 `paid`/`paidChars`（MiniMax，扣费）。渲染或换音色前先看一下，告诉用户会不会扣费。
   6. 重配方案与进度（2026-12-17，TASK-20261217-004）：页面上点“只重配这一句”、改某句的音色或语速情绪、“一键全部切换”或“现在配这 N 句”时，会先列出方案（哪些句子、免费还是扣费、要不要加载克隆模型、预计多久、配完哪些镜头的预览要重做），用户点“开始重配”才配，配的时候显示步骤、每句状态、进度条和剩余时间，可以停止。你也照这个顺序：先 `video_storyboard_revoice_plan {id, lines?, voice_id?, force?}`（只读，不配音不扣费）把方案讲给用户；有 MiniMax 句子要用户同意扣费后，再 `video_storyboard_revoice {id, lines?, voice_id?, force?}`（给 voice_id 会先改设置再配），用 `video_job_get` 看 `progress.phase`（load 加载模型 / synth 逐句合成 / timeline 重排时间线 / done）和 `progress.done/total/current` 向用户汇报进度。停止用 `video_job_cancel`，已配好的句子会保留。配完后提醒用户哪些镜头的预览要重新渲染（结果里的 `impact`）；静帧不用重出。
18. 外部素材（2026-12-17）：用户导入的实拍视频、照片、录音或任何其他文件，存在 `data/video-studio/episodes/<id>/media/`，每个可以写名称和备注（拍的是什么、打算怎么用）。入口有两个，文件是同一份：02 分镜处理左侧“外部素材”，和镜头“素材”页签的“道具和其他素材 → ＋ 外部素材”（选现有的或直接导入，导入后挂到这个镜头）。
   1. `video_media_list {id}` 看有哪些、时长分辨率、备注、项目内路径和用在哪些镜头（`usedBy`）；`video_media_update` 改名称/备注；`video_media_delete` 移到 `data/video-studio/trash/media/`（只在用户明确要删这个文件时用）。
   2. 用户给你一个文件让你导入：复制进上面的 media 文件夹（保留扩展名，文件名不要以点开头），再 `video_media_list`，新文件会自动登记并读出时长分辨率。
   3. 挂在镜头上的外部素材（2026-12-21）：`video_storyboard_get` 里镜头的 `assets` 有 `state:'media'` 的项，`name` 是文件名；同一个镜头的 `media` 字段给出名称、类型、备注和路径（`missing:true` 是文件已被删除）。**这是用户点名要用在这个镜头里的东西**，写画面前先看备注，需要时用读图工具看原图（HEIC 先转 jpg；视频用 ffmpeg 抽一帧到项目内 `.cache/`）。`video_shot_save` 的 `assets` 是整张表：改别的素材时把这些项原样带上，不要弄丢；也可以替用户挂：`{name:'<文件名>', state:'media'}`。
   4. **照片能放进画面**：在项目根目录运行 `node .agents/skills/teaching-video-studio/scripts/photo-to-scene.mjs <id> <文件名> [最长边，默认 960]`（HEIC、SVG 和手机照片的方向都会处理好），它生成 `scene/episodes/<id>/photos/photo-xxxx.js` 并打印 import 语句。然后在镜头文件里画：
      ```js
      import { createBoard } from '../../../engine/build.js';
      import { photo, width, height } from '../photos/photo-xxxx.js';
      // build({ scene }) 里：w 是照片在场景里的宽度，高度按比例
      const w = 4, board = createBoard({ size: 0.4, fixed: [w, w * height / width], custom: (c) => c.drawImage(photo(), 0, 0, c.canvas.width, c.canvas.height) });
      board.position.set(0, 2.6, 1.5); scene.add(board);
      ```
      要更清晰就把 `size` 调小（贴图更细）、最长边调大（最大 1920）。不要用 `new Image()` 或 `fetch`：渲染一帧不会等图片加载。新增照片文件会让这一集其他镜头显示“需重做（代码变了）”，用 `video_storyboard_recheck` 复查，画面没变的会恢复。单文件分集要先拆成镜头文件。
   5. **视频和录音还不能渲染进画面和成片。** 用户想用时先商量方案（截几张照片用、画中画、片头片尾，或给渲染引擎加载入入口等），确认后再改代码；不要自己决定去改渲染引擎。

## 3. 素材库 → 风格素材（现在只改颜色、灯光、字体、字幕，不改造型）

风格以后会扩展成整体的 AI 生成画风（包括画面元素和界面样式），现在还只有下面这些取值。

1. 了解现有风格：
   - `video_style_list` 列出全部风格。
   - `video_style_get` 返回覆盖项（style）和完整取值（resolved）。
   - 内置风格（classroom-warm、mint-fresh、chalkboard、night-lab）只读。
2. 新建风格：`video_style_duplicate {id, newId, name}` 复制一个，再用 `video_style_save` 修改，有两种写法：
   - 只写想覆盖的键，并设 `base` 继承其他值。
   - 写完整取值。
3. 可读性要求：
   - `palette.ink` 是板子和标签上的文字色。板子 `board` 偏浅时，ink 必须深色。
   - 深色背景要提高 `light.hemi/key` 的强度，否则角色发黑。
   - 字幕的 `primary`/`outline` 要形成对比。
4. 预览：`video_assets_thumbnails {style}`（peer `video-library`）。缩略图在 `data/video-studio/library/thumbs/<style>/`，用 `workspace_read_file`（base64）实际看图后再下结论。
5. 套用到分集：`video_episode_set_style {id, style}`，下一次渲染会重做全部分段。告诉用户需要重新出片，以及大致耗时。
6. 删除：`video_style_delete`，只在用户明确要求时使用。被其他风格继承的风格不能删。

## 4. 素材库 → 模型素材（每个素材自己的快照，2026-12-11 起）

1. 查看现状：`video_assets_catalog {style}` 列出注册资产（一个素材一个源文件）、缩略图是否过期。
2. 快照只跟单个素材挂钩：只保存这个素材自己的源文件和它在 `assets.lock.json` 里的指纹，每个素材最多保留 10 份（旧的自动删除）。
   - 自动保存：页面“让 AI 修改”之前、源码有变化时（服务每 5 分钟检查）、恢复之前。
   - `video_asset_snapshot_save {name, note}` 手动存一份；和最近一份相同时跳过。
   - `video_asset_snapshot_list {name}` 列出快照（`same` 表示和现在的源码相同），`video_asset_snapshot_source {name, id}` 读快照里的源码。
3. 恢复：`video_asset_snapshot_restore {name, id}`，只在用户明确要求时使用。
   - 只恢复这一个素材，其他素材不受影响；恢复前会先把现在的版本存一份 backup。
   - 渲染进行中会被拒绝（`RENDER_BUSY`），打包失败自动撤回（`RESTORE_BROKEN`）。
   - 恢复后用到它的结果会标成 `code` 需重做；用户要的话用 `video_asset_redo {name}` 重做旧视频，或在 02 分镜处理页复查画面。
4. 旧的整包快照（2026-12-11 之前的 `data/video-studio/library/snapshots/`）仍保留在磁盘上，页面和 MCP 不再使用；接口见 video-library 契约。

## 5. 素材库 → 音乐素材、音色素材（2026-12-17）

1. 音乐素材是全局配乐库 `data/video-studio/music/`，所有分集共用。`video_music_library_list` 列出曲子和 `usedBy`（哪些分集的 `bgm.json`/`bgm.chain.json` 在用）。`video_music_library_delete {name}` 移到 `data/video-studio/trash/music/`，有分集在用时返回 409 `MUSIC_IN_USE`，要先给那些分集换配乐；只在用户明确要求时删。给分集选曲、AI 生成配乐仍在 02 分镜处理 → 配乐。
2. 音色素材就是声音克隆（写文字 → 录音 → 生成后固定 → 试听，由用户在页面上做；没生成的音色不能配音）。第一次用要先在这一页点“一键下载”下载模型 VoxCPM2（约 5 GB，由用户点）；报 ENGINE_NOT_INSTALLED 时请用户去下载。默认音色只影响以后新建的分集：`video_voice_default_get`、`video_voice_default_set {voice:{voice_id, speed?, emotion?}, label?}`，`voice:null` 恢复内置音色。已有分集换音色用第 2 节第 17 条。

## 汇报

- 汇报实际结果：时长、文件位置、校验项。
- 没看过画面，就不能说"效果正确"。
- 删除、恢复、更新基线等改变用户数据的操作，先确认再做，完成后说明怎样撤销。
