# voice-clone HTTP 契约 v1

2026-12-16，TASK-20261216-001。仅本机回环 `127.0.0.1:$SEED_VOICE_CLONE_PORT`（默认 4540）。前端经 video-studio 的 `/voice-clone/*` 原样转发访问（浏览器地址 `/api/video/voice-clone/*`）；video-voice 直接调用 `POST /synthesize`。没有身份验证（只绑定回环地址）。成功都是 HTTP 200（任务类接口立即返回 Job，用 `GET /jobs/:id` 轮询）。错误格式 `{error:{service:'voice-clone', code, message, detail?}}`。

共享约定（`contracts/voice-clone.mjs`）：音色编号 `^[a-z0-9][a-z0-9_-]{1,31}$`；脚本里的音色 ID 写 `clone:<音色编号>` 表示用这个克隆音色；一次合成最多 2000 字；语速 0.5–2；参考音去掉首尾静音后 3–60 秒。

## 接口

| 方法 地址 | 输入 | 成功输出 |
|---|---|---|
| GET /health | – | `{ready:true, service:'voice-clone'}` |
| GET /status | – | `{engine:{name:'VoxCPM2', license:'Apache-2.0', installed, packages:{voxcpm, torch}, model:{repo, ready, revision, bytes, dir}, ready, tools:{python, uv}\|null}, worker:Worker, install:Job\|null, limits:{textMax, speedMin, speedMax}}`。`tools` 只在还没装好时返回（有没有找到 Python 和 uv）。不启动 Python |
| POST /engine/install | – | Job（kind install）：缺什么装什么——建 `.venv`、装 `engine/requirements.txt`、下载模型；已装好的步骤跳过，可重复点。已有安装在跑时返回那个任务。会从 PyPI 下载约 2 GB、从 Hugging Face 下载约 5 GB。result `{installed, packages, model, ready}` |
| POST /engine/start | – | Job（kind load）：预先加载模型。result `Worker` |
| POST /engine/stop | – | `{worker:Worker}`：结束 Python 进程、释放内存；排队中的合成以 ENGINE_STOPPED 失败 |
| GET /profiles | – | `{profiles:[Profile]}`，最近修改的在前 |
| POST /profiles | `{name(1–40 字，不能换行), id?, note?(≤200)}` | Profile；不给 id 时生成 `v` + 6 位十六进制 |
| GET /profiles/:id | – | Profile |
| PATCH /profiles/:id | `{name?, note?, text?(逐字稿，≤1000 字)}` | Profile |
| DELETE /profiles/:id | – | `{deleted, trash:'voice-clone/trash/<时间>-<编号>'}`：移到回收站，不是永久删除 |
| POST /profiles/:id/reference?name=<原文件名> | 请求体是音频文件本身（≤100 MB；mp3/wav/m4a/aac/ogg/flac/webm/mp4/caf/aiff） | Profile + `textCleared`：ffmpeg 去掉首尾静音（-45 dB）、转单声道 48 kHz 16-bit，存为 `reference.wav`。换参考音时旧逐字稿会被清空（`textCleared:true`），因为逐字稿必须和录音一字不差 |
| GET /profiles/:id/reference | 支持 Range | `audio/wav` |
| POST /jobs/speak | `{profile, text, speed?}` | Job（kind speak）：页面试听。result `{file:'<名>.wav', dur, seconds, mode, speed, profile}`；没有参考音（REFERENCE_MISSING）或引擎没装好（ENGINE_NOT_INSTALLED）时直接 409，不开任务 |
| GET /outputs/:name.wav | 支持 Range | `audio/wav`（试听结果，只留最近 40 个） |
| POST /synthesize | `{profile, text, speed?}` | 200 `audio/wav`（单声道 48 kHz 16-bit），响应头 `x-voice-clone-duration`（秒）、`x-voice-clone-mode`（ultimate/reference）。给 video-voice 用；调用方断开连接时，还没开始的合成会取消；文件发完即删 |
| GET /jobs/:id · POST /jobs/:id/cancel | – | Job。取消排队中的合成立即生效；正在合成的一句会合成完再丢弃结果 |

- Profile：`{id, name, note, text, reference:{file, dur, originalName, at}\|null, createdAt, updatedAt, voiceId:'clone:<id>', mode:'ultimate'\|'reference'\|null}`。有逐字稿时用“极致克隆”（参考音 + 逐字稿续写，最像），只有参考音时用“普通克隆”。
- Worker：`{state:'stopped'\|'loading'\|'ready'\|'busy'\|'error'\|'stopping', device?, sampleRate?, loadSeconds?, loadedAt?, lastError:{code,message}\|null, queued, idleMinutes}`。
- Job：同 `contracts/video-service.mjs`（`{id, kind, state, progress, log, result, error, …}`）。

## 错误码

| code | HTTP | 调用方处理 |
|---|---|---|
| INVALID_PROFILE | 400 | 音色编号格式不对 |
| PROFILE_NOT_FOUND | 404 | 音色不存在（可能已删除），让用户重新选择 |
| PROFILE_EXISTS | 409 | 换一个编号 |
| INVALID_NAME / INVALID_TEXT / INVALID_SPEED | 400 | 输入问题，原样提示 |
| UNSUPPORTED_AUDIO / INVALID_AUDIO | 400 | 换一个录音文件 |
| REFERENCE_TOO_SHORT / REFERENCE_TOO_LONG | 400 | 重新录 10–20 秒 |
| BODY_TOO_LARGE | 413 | 文件超过 100 MB |
| REFERENCE_MISSING | 409 | 先录参考音 |
| ENGINE_NOT_INSTALLED | 409 | 先点“安装引擎” |
| PYTHON_MISSING | 500 | 安装 Python 3.10–3.12（macOS：`brew install python@3.12`）后重试 |
| INSTALL_FAILED / INSTALL_INCOMPLETE | 500 | 看任务日志；网络问题可重试，已完成的步骤不会重做 |
| ENGINE_MISSING / ENGINE_SPAWN_FAILED / ENGINE_CRASHED / ENGINE_STOPPED | 500 / 409 | 引擎没起来或中途退出；message 带 Python 最后几行输出。可重试，下次合成会重新启动 |
| ENGINE_LOAD_TIMEOUT | 504 | 模型加载超过 10 分钟 |
| SPEAK_TIMEOUT | 504 | 一句超过 15 分钟，引擎已停止 |
| SPEAK_FAILED | 500 | 合成失败，原样提示 |
| CANCELLED | – | 任务被取消 |

## 引擎进程协议（内部，`engine/worker.py`）

启动：`.venv/bin/python -I -u engine/worker.py --model data/voice-clone/models/VoxCPM2`，工作目录 `data/voice-clone/`，离线环境变量。stdout 只用于协议，一行一个 JSON：先发 `{type:'ready', device, sample_rate, load_seconds}`；收 `{id, op:'synthesize', text, out, reference_wav, prompt_wav?, prompt_text?, cfg, steps}`，回 `{type:'result', id, out, duration, seconds}` 或 `{type:'error', id, code, message}`；收 `{op:'shutdown'}` 退出。加载失败发 `{type:'fatal', code, message}`。合成参数固定 cfg 2.0、steps 10（VoxCPM2 默认）。

## 调用方

- video-studio：`/voice-clone/*` 原样转发；`/jobs/:id?peer=voice-clone` 查询本服务的任务。
- video-voice：配音时遇到音色 `clone:<编号>` 的句子调 `POST /synthesize`，把 WAV 转成 mp3 写入分集 `audio/`，清单记 `provider:'voice-clone', model:'VoxCPM2'`（见 video-voice CONTRACT.md）。
