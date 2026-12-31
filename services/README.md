# Saplingagent service index

Start with the [local development guide](../docs/development-guide.html). It explains where to make an edit, which contract to read and how to verify the result. Service source lives in the directories below.

| Module | Service overview | Contract | Deployment | Responsibility |
| --- | --- | --- | --- | --- |
| App frontend | [Overview](../front/SERVICE.md) | [Contract](../front/CONTRACT.md) | [Run and deploy](../front/DEPLOY.md) | Pages, layout, chat controls and the rendered-page bridge |
| Chat Agent | [Overview](../backend/agent-runtime/SERVICE.md) | [Contract](../backend/agent-runtime/CONTRACT.md) | [Run and deploy](../backend/agent-runtime/DEPLOY.md) | Browser chat API, SSE, engines, session handoff and cancellation |
| Workspace | [Overview](../backend/workspace/SERVICE.md) | [Contract](../backend/workspace/CONTRACT.md) | [Run and deploy](../backend/workspace/DEPLOY.md) | Session, attachment, preference and request storage |
| App builder | [Overview](../backend/app-builder/SERVICE.md) | [Contract](../backend/app-builder/CONTRACT.md) | [Run and deploy](../backend/app-builder/DEPLOY.md) | File and command operations, change records and the page broker |
| Application MCP | [Overview](../backend/mcp-runtime/SERVICE.md) | [Contract](../backend/mcp-runtime/CONTRACT.md) | [Run and deploy](../backend/mcp-runtime/DEPLOY.md) | Built-in engine tools, project Skills and 40 teaching-video `video_*` tools over stdio |
| ai视频工作台（前端） | [front/features/teaching-video](../front/features/teaching-video/TeachingVideo.tsx) | 经 `/api/video/*` 调用 video-studio | 随前端构建 | 出片（分集、流水线、横竖屏、预览、配音设置、一致性校验）、剪辑、声音克隆（2026-12-16）、素材库、风格库五个标签页 |
| video-studio | [Overview](../backend/video-studio/SERVICE.md) | [Contract](../backend/video-studio/CONTRACT.md) | [Run and deploy](../backend/video-studio/DEPLOY.md) | 分集脚本、时间线、出片编排、成片下载（前端唯一入口，经 agent-runtime 的 video-proxy 转发） |
| video-render | [Overview](../backend/video-render/SERVICE.md) | [Contract](../backend/video-render/CONTRACT.md) | [Run and deploy](../backend/video-render/DEPLOY.md) | three.js 确定性逐帧渲染、抽帧、编排规则与一致性校验 |
| video-voice | [Overview](../backend/video-voice/SERVICE.md) | [Contract](../backend/video-voice/CONTRACT.md) | [Run and deploy](../backend/video-voice/DEPLOY.md) | MiniMax 配音（用户自填 Key）、配音设置；克隆音色的句子转给 voice-clone |
| voice-clone | [Overview](../backend/voice-clone/SERVICE.md) | [Contract](../backend/voice-clone/CONTRACT.md) | [Run and deploy](../backend/voice-clone/DEPLOY.md) | 本机声音克隆（VoxCPM2，Python 引擎在服务内 .venv）：音色档案、参考录音、试听；配音时 `clone:<音色>` 的句子由它合成，不扣费 |
| video-compose | [Overview](../backend/video-compose/SERVICE.md) | [Contract](../backend/video-compose/CONTRACT.md) | [Run and deploy](../backend/video-compose/DEPLOY.md) | ffmpeg 拼接、混音、配乐、字幕文件、成片校验、剪辑导出（切段、调速、转场） |
| video-library | [Overview](../backend/video-library/SERVICE.md) | [Contract](../backend/video-library/CONTRACT.md) | [Run and deploy](../backend/video-library/DEPLOY.md) | 风格库（内置/自定义风格、继承、预览）与素材库（资产目录、缩略图、模型包快照与恢复） |
| clawtask-auth | [Overview](../backend/clawtask-auth/SERVICE.md) | [Contract](../backend/clawtask-auth/CONTRACT.md) | [Run and deploy](../backend/clawtask-auth/DEPLOY.md) | Clawtask 账号登录、2FA、单飞续期、设备密钥对与 WireGuard 分流配置、VPN 连通检测与中转站接入（固定 model: auto） |
| Service manager | [Overview](../kernel/services/runtime-manager/SERVICE.md) | [Contract](../kernel/services/runtime-manager/CONTRACT.md) | [Run and deploy](../kernel/services/runtime-manager/DEPLOY.md) | Managed launch, health checks, ports, restart and shutdown |
| AI configuration | [Overview](../kernel/services/ai-config/SERVICE.md) | [Contract](../kernel/services/ai-config/CONTRACT.md) | [Run and deploy](../kernel/services/ai-config/DEPLOY.md) | Account and provider configuration for the separate setup page |
| Engine adapters | [Overview](../kernel/engines/SERVICE.md) | [Contract](../kernel/engines/CONTRACT.md) | [Run and deploy](../kernel/engines/DEPLOY.md) | Codex, Claude Agent, OpenCode and Grok Build adapters |
| Setup lifecycle | [Overview](../kernel/configuration/SERVICE.md) | [Contract](../kernel/configuration/CONTRACT.md) | [Run and deploy](../kernel/configuration/DEPLOY.md) | Independent setup process, folder moves and launcher handoff |
| Native launcher | [Overview](../kernel/launcher/SERVICE.md) | [Contract](../kernel/launcher/CONTRACT.md) | [Run and deploy](../kernel/launcher/DEPLOY.md) | Local dependency preparation, native launcher build and startup |
| External MCP access | [Overview](../kernel/services/mcp-access/SERVICE.md) | [Contract](../kernel/services/mcp-access/CONTRACT.md) | [Run and deploy](../kernel/services/mcp-access/DEPLOY.md) | Local stdio tools for external AI clients |

## Application extension and platform tooling

- Put business UI in [front/features/](../front/features/README.md) and mount it from [front/App.tsx](../front/App.tsx). Place independent Node services in `backend/<service>/`. Use [service startup](../docs/project-services.html) for discovery, `config/services.json`, readiness and port mapping.
- Find project workflows in [.agents/skills/](../.agents/skills/) and the account-setup UI in [kernel/ui/setup/](../kernel/ui/setup/README.md).
- See the [kernel contract](../kernel/CONTRACT.md) for source ownership and recovery, and the [tooling contract](../kernel/tooling/CONTRACT.md) for local or shared platform dependencies.
- When editing an interface, keep the module contract in sync with the [API reference](../docs/api-interfaces.html). For current project status and recovery, use the [runtime guide](../docs/project-status.html).
