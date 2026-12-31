# voice-clone 服务说明

- 任务：TASK-20261216-001，Claude Code。状态：代码完成，隔离环境自检通过（见 TODO.md）；还没用用户本人的声音做过听感验收。
- 职责：本机声音克隆。管理“音色档案”（要朗读的文字 + 照着它念的录音，生成后固定；只有极致克隆，2026-12-23 TASK-20261223-001），用开源模型 VoxCPM2（Apache-2.0）在本机合成。给“声音克隆”页面试听用，也给 video-voice 配音用：脚本里音色写 `clone:<音色编号>` 的句子由本服务合成，不需要 MiniMax Key，不扣费。
- 不负责：分集脚本、配音清单、时间线（video-voice / video-studio）；不调用任何付费接口；合成时不联网（模型从本地目录加载，`HF_HUB_OFFLINE=1`）。
- 声音只用于用户自己或已获本人同意的声音；页面上有提示。

## 结构

```text
server.mjs              HTTP 路由、试听任务、给 video-voice 的同步合成
lib/setup.mjs           路径、一键下载（建 .venv、装 Python 包、下载模型）、下载状态
lib/engine.mjs          Python 引擎子进程：按需启动、单队列合成、超时、空闲自动释放
lib/profiles.mjs        音色档案：写文字 → 录音 → 生成（固定）；改名、删除（进回收站），录音转码与校验
engine/worker.py        常驻 Python 进程：加载 VoxCPM2，stdin/stdout 一行一个 JSON
engine/model.json       模型名称、官方地址、固定版本、每个文件的大小和 SHA-256（换模型版本改这里）
engine/download_model.py 按清单下载：选快的地址、断了接着下、自动换地址、核对后写完成标记
engine/requirements.txt  直接依赖：voxcpm==2.0.3、requests（下载模型用，voxcpm 本来就依赖）
engine/requirements.lock.txt 2026-12-16 实测可用的完整版本清单（uv pip freeze）
```

共享契约：`contracts/voice-clone.mjs`（`clone:` 前缀、音色编号规则、文字与语速上限），`contracts/video-service.mjs`（HTTP、日志、任务）。

## 启动与停止

- 由 Saplingagent 运行管理器自动发现 `server.mjs`，注入 `PORT` / `SEED_VOICE_CLONE_PORT`；单独调试 `node backend/voice-clone/server.mjs`（默认 127.0.0.1:4540）。健康检查 `GET /health`。SIGTERM 停止，同时结束 Python 子进程。
- Node 服务本身很轻。Python 引擎只在第一次合成或点“加载模型”时启动（加载约 10–15 秒），空闲 15 分钟自动退出以释放内存（`VOICE_CLONE_IDLE_MINUTES`，0 表示不自动退出）。2026-12-16 在 M5 Pro 48GB 上实测：设备 mps，峰值内存约 15 GB，合成速度约等于音频时长（实时率约 1）。

## 运行环境（项目内）

| 项 | 位置 | 说明 |
|---|---|---|
| Python | 本机 Python 3.10–3.12（优先 `VOICE_CLONE_PYTHON`，再找 python3.12/3.11/3.10/python3，再 `uv python find`） | 只用来建虚拟环境；实测 Homebrew Python 3.12.13 |
| 虚拟环境 | `backend/voice-clone/.venv/`（约 1.8 GB） | 有 uv 用 `uv venv` + `uv pip`，否则 `python -m venv` + pip |
| 模型 | `data/voice-clone/models/VoxCPM2/`（约 4.6 GB） | `openbmb/VoxCPM2`，固定版本，完成标记 `.voice-clone-model.json`；没下完的部分在 `.download/`。不随任何安装包分发，由用户在页面点“一键下载”（2026-12-31，TASK-20261231-001） |
| 下载缓存 | `.cache/voice-clone/`（uv、pip、Hugging Face 缓存） | `UV_CACHE_DIR`、`PIP_CACHE_DIR`、`HF_HOME`、`MODELSCOPE_CACHE` 都指向这里 |

以上都被 Git 忽略。新增依赖的原因：声音克隆需要 PyTorch 和 VoxCPM 推理代码，Node 里没有可用的本地实现。降噪模型（ZipEnhancer）没有启用，避免额外下载。

## 依赖服务

无（被 video-studio 转发、被 video-voice 调用）。系统工具：`ffmpeg`、`ffprobe`（参考音转码、变速、读时长）。

## 数据

- 音色：`data/voice-clone/profiles/<编号>/profile.json`（`{id, name, note, text, reference:{file, dur, originalName, at, text}, fixedAt, createdAt, updatedAt}`）和 `reference.wav`（单声道 48 kHz 16-bit，去掉首尾静音，3–60 秒）。录音和逐字稿是用户内容，不是凭据。
- 删除音色不是永久删除：整个目录移到 `data/voice-clone/trash/<时间>-<编号>/`，需要时手动放回或删除。
- 试听结果：`data/voice-clone/outputs/*.wav`，只留最近 40 个。给 video-voice 的同步合成结果发送后立即删除。
- 任务记录：`data/voice-clone/jobs.json`（最多 60 条），重启后运行中的任务标为 interrupted。

## 日志

`logs/voice-clone/voice-clone-YYYY-MM-DD.log`，JSON 行，info/warn/error，保留 30 天，启动时清理。记录音色编号、字数、时长、耗时、错误码；不记录合成文本和逐字稿全文。Python 引擎的 stderr 只保留最后几行放进错误信息。

接口：CONTRACT.md；部署与回滚：DEPLOY.md；来源：REFERENCES.md；交接：ai-tasks/TASK-20261216-001.md。
