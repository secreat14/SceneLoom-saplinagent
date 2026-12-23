# FINAL_GOAL

> 状态：用户已于 2026-12-07 确认第 5 节五项决定；其余内容为 TASK-20261207-001 起草，依据现有模板（`course-video-project.zip`、`GUIDE.md`）与当日市场调研。
> 面向人的完整定位说明见 `docs/positioning.html`。
> 本应用基于 Saplingagent 内核 1.0.3（MIT）构建；第 6 节保留内核随附的平台目标与限制，作为底座事实。

## 1. 最终目标

做一款**面向需要生成教学视频的人的代码驱动视频生成软件**，以 Saplingagent 应用形式交付并上架 clawtask 应用商店：输入旁白脚本，输出成片；画面由 three.js 代码建模、逐帧确定性渲染，角色、道具与风格跨集**可证明一致**。

一句话定位：**脚本进，成片出；同一个角色在每一集都长得一样。**（谁出场由用户按分集和镜头选，2026-12-21 用户要求不写死）

## 2. 核心范围

1. **出片管线**：脚本 → TTS 配音（实测时长）→ 时间线 → 逐帧渲染 → 合成（旁白、配乐、字幕）→ 成片校验。以现有模板为基础通用化。
2. **一致性体系**：风格令牌唯一来源、资产注册表与渲染指纹、全季共用模块（机位/主角/片头/HUD）、静态规则检查（由正则升级为 AST 或受限 DSL）、像素级校验。
3. **LLM 编排**：LLM 只生成"编排层"（哪个资产、何时、做什么动作、挂在旁白哪个词上），输出必须通过一致性校验；附"抽帧 → 视觉审阅 → 修改"闭环。
4. **资产库**：代码建模资产 + 受风格令牌约束的 GLB 导入；每个资产有指纹与转面图。
5. **以镜头为单位**：一集就是一串镜头，镜头数由用户定，不预设"问题—概念—例子—误解—总结"这类段落（2026-12-21 用户决定，取代原来的教学结构模板）。
6. **预览与局部重渲**：抽帧预览、按段重渲、断点续渲。

## 3. 暂不包含

- 写实人物、真人风格、复杂表演类内容。
- 扩散模型风格化层（作为后续可选方向，见 `docs/positioning.html` 路线图第 4 阶段，需另行批准）。
- 通用营销动效、模板化短视频剪辑。
- 多人在线协作编辑、云端 SaaS。
- Remotion 等带商业授权门槛的第三方视频框架（渲染管线自研）。
- 自研 TTS / 配乐模型（只接外部服务，接口可替换）。

## 4. 验收标准（MVP）

1. 用一份新的旁白脚本 + 现有资产库，**不手写编排代码**，通过 LLM 编排生成一集 3 分钟以上的成片。
2. 成片通过成片校验：规格、帧数、分段对齐、音画同步、响度、字幕烧录。
3. 一致性校验全部通过；用到共用主角（机器人、孩子）的分集之间，片头主角像素一致。
4. 修改一句旁白后，只需重跑配音、时间线及受影响分段，动作自动对齐新时长。
5. TTS、配乐服务可通过配置替换，不依赖单一私有连接器。
6. 同时支持横屏 16:9（1920×1080）与竖屏 9:16（1080×1920）出片。
7. 按 Saplingagent 指南打包：`sapling-app.json`、`readme.html`、`README.md`、`LICENSE`、`build.sh` 齐全，在含空格路径的新目录中安装、启动、出片自测通过。

## 5. 已确认的决定（2026-12-07，用户）

| 事项 | 决定 |
|---|---|
| 目标用户 | 需要生成教学视频的人（教师、课程制作者、培训人员等） |
| 交付形态 | 按 clawtask Saplingagent 接入指南构建为 Saplingagent 应用：`front/` 前端 + `backend/<service>/` 独立服务，本地运行，上架商店 |
| 授权 | 商业授权（应用自身代码）；第三方依赖保留各自许可声明 |
| 渲染框架 | 不迁移 Remotion，避开第三方商业授权；沿用自研 three.js + Playwright + ffmpeg 管线 |
| 画幅 | 需要支持竖屏（9:16），同时保留横屏（16:9） |

## 6. 底座：Saplingagent 平台（内核随附原文，未改写）

Saplingagent is a minimal software seed package that users can modify themselves. Start with one web page and a chat interface. Build and adapt a local application through conversation. Frontend: front/; backend: backend/; documentation: docs/. All platform implementation and the independent setup website live in kernel/. Ordinary application changes stay outside kernel and integrate services through config/services.json; explicit platform maintenance retains unchanged Full Access. Source, rules, sessions and runtime state belong to this application folder. Compatible third-party Node/AI tools, Go and engine SDKs may use the per-user library under rule11; portable mode keeps them inside this folder.

### Folder boundary and conversation receipts

All project-owned application code, rules, MCP, Skills, configuration, documentation and launcher helpers belong to this complete folder. Maintainer development does not modify external code or depend on sibling checkouts. Application dependencies install locally; the approved third-party tool library is shared per user unless portable mode is selected. Declared model services and OS tools remain external requirements. Rules recommend customer edits stay in this folder by default; explicit customer requests may target external code using unchanged Full Access, without path protection or permission gates. Every final assistant reply, including read-only conversation, must include the eight-field completion-review receipt from rules/README.md with actual results. Read-only replies remain unregistered.

### Implemented

Project-local installation through Bash (Windows requires Git Bash) on macOS 13.5+, your own ChatGPT account or custom Codex/OpenCode/Claude Agent API scheme through an independent configuration page, official App Server and Claude Agent SDK integration, application MCP tools, eight standalone external-AI MCP tools, 3 project Skills, streaming chat, local sessions and customer-local native launcher compilation. External AI / MCP supports local stdio clients without a built-in model account; the external client supplies its own AI access and approval policy. Full Access uses the current OS user's permissions, without directory protection, per-operation confirmation or automatic root elevation. Restore only on explicit user request.

### Limits

Project-owned source and documentation use the MIT license included in this package: commercial use, modification and distribution are permitted with its copyright and permission notice, including upstream attribution, retained. Third-party components, model services and authentication retain their own conditions. Read the shipped guides for language controls available in this source revision; interface language does not rewrite user conversation content. Cloud synchronization, Developer ID/store-signed native distribution, self-extracting seeds, Linux desktop launcher export and proven long-term layout adaptation are not implemented. Actual model access, quota and network availability depend on your account and requests. 

### Source

Commit: ea168af3bc428ee847dab25c74b939229d7fb814. Manifest: delivery.json. Installation: docs/macos-install.html. This is a new application folder; the developer's task and approval records do not authorize changes here. Follow this application's user's requests.
