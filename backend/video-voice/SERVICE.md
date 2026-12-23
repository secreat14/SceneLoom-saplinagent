# video-voice 服务说明

- 任务：TASK-20261207-002，Claude Code。状态：代码完成；没有用真实 Key 测试过（需要用户自填 Key）。
- 职责：用用户自己的 MiniMax API Key 把脚本旁白逐句合成为 mp3，写入 `audio/<lineId>.mp3` 和 `manifest.json`（每句的 tts 文本、时长、文件）。只重做文本或音色有变化的句子。每合成一句就写一次清单，中断后可续做。另外保存配音设置（区域、模型）和密钥。
- 音乐生成（2026-12-08，TASK-20261208-001）：`POST /jobs/music` 用同一个 Key 请求 MiniMax 音乐生成（纯音乐），保存为分集 `bgm/theme-<时间>.mp3`，不改 bgm.json。会扣费，只请求一次、不重试。实测这个账户返回 2153（2026-08-20 起只对历史付费用户开放），所以目前用不了。
- 克隆音色（2026-12-16，TASK-20261216-001）：音色 ID 写 `clone:<音色编号>` 的句子不走 MiniMax，改调本机 voice-clone 服务 `POST /synthesize`（VoxCPM2），返回的 WAV 用 ffmpeg 转成单声道 32 kHz mp3 写入 `audio/<lineId>.mp3`，清单记 `provider:"voice-clone", model:"VoxCPM2"`。这些句子不需要 Key、不扣费、不记用量；语速由 voice-clone 处理，情绪不适用。一集全是克隆句时不读取密钥。
- 不负责：时间线、字幕、渲染、合成；不向前端返回密钥原文；克隆音色的档案和模型（voice-clone）。

## 结构

`server.mjs`（路由、密钥文件、任务）；`lib/minimax.mjs`（T2A v2 调用、错误码映射、区域与模型清单）；`lib/music.mjs`（音乐生成调用与错误码）。

## 启动

自动发现，`SEED_VIDEO_VOICE_PORT`；手动 `node backend/video-voice/server.mjs`（默认 4530）。`GET /health`。依赖系统 `ffprobe`，用来读取 mp3 时长。

## 密钥与设置

- 密钥：`local-secrets/api-keys/tts-minimax.json`，目录 0700，文件 0600，Git 忽略，并登记在 `local-secrets/notes/project-secrets.json`（id `tts-minimax`）。接口只返回 `configured:true/false`。DELETE 会删除该文件。
- 设置：`config/video-voice.json` `{provider, region, model}`，不含秘密。
- 录音与逐句设置（2026-12-09）：用户上传的录音转成单声道 mp3 存为 `audio/<lineId>.mp3`，原来的 AI 配音备份为 `audio/<lineId>.ai.mp3`，清单记 provider recording；录音的句子从不重新 AI 配音。每句的音色、语速、情绪按 这句 > 角色（script.voices）> 全集（script.voice）取值。转码用系统 ffmpeg（与 video-compose 相同）。
- 用量：`data/video-voice/usage.json`（2026-12-09），每次成功配音或生成配乐后记次数、字数、秒数和分集编号，不记文本和密钥；实际费用以 MiniMax 账单为准。

## 日志

`logs/video-voice/video-voice-YYYY-MM-DD.log`，保留 30 天。记录句子 ID、时长、错误码；不记录密钥，也不记录完整朗读文本。

依赖服务：voice-clone（只在有 `clone:` 句子时调用，地址 `SEED_VOICE_CLONE_PORT`；没启动时这些句子以 CLONE_UNAVAILABLE 失败）。2026-12-17（TASK-20261217-004）起，配音任务在第一句克隆句之前读 voice-clone `GET /status`：模型没加载时调 `POST /engine/start` 并每秒查 `GET /jobs/:id`，进度里报 `stage:'loading'`；引擎没安装（`engine.ready === false`）时以 ENGINE_NOT_INSTALLED 失败；状态读不到时跳过预加载，照旧由 `/synthesize` 自己加载。`/plan` 用这几项估算不调用 voice-clone。被 video-studio 调用。外部平台：MiniMax，见 REFERENCES.md。
