# voice-clone HTTP 契约 v1

2026-12-16，TASK-20261216-001。仅本机回环 `127.0.0.1:$SEED_VOICE_CLONE_PORT`（默认 4540）。前端经 video-studio 的 `/voice-clone/*` 原样转发访问（浏览器地址 `/api/video/voice-clone/*`）；video-voice 直接调用 `POST /synthesize`。没有身份验证（只绑定回环地址）。成功都是 HTTP 200（任务类接口立即返回 Job，用 `GET /jobs/:id` 轮询）。错误格式 `{error:{service:'voice-clone', code, message, detail?}}`。

共享约定（`contracts/voice-clone.mjs`）：音色编号 `^[a-z0-9][a-z0-9_-]{1,31}$`；脚本里的音色 ID 写 `clone:<音色编号>` 表示用这个克隆音色；一次合成最多 2000 字；语速 0.5–2；录音去掉首尾静音后 3–60 秒。

**只有极致克隆**（2026-12-23，TASK-20261223-001，用户要求）：一个音色 = 一段文字 + 照着它一字不差念的录音。顺序固定：保存文字 → 录音 → 生成。生成后文字和录音不能再改，想换就新建一个音色；没生成的音色不能试听和配音。不再有只用录音的“普通克隆”。

## 接口

| 方法 地址 | 输入 | 成功输出 |
|---|---|---|
| GET /health | – | `{ready:true, service:'voice-clone'}` |
| GET /status | – | `{engine:{name:'VoxCPM2', license:'Apache-2.0', installed, packages:{voxcpm, torch}, model:{name, repo, sources:[{id, label, page}], ready, revision, bytes, downloaded, dir}, ready, tools:{python, uv}\|null}, worker:Worker, install:Job\|null, limits:{textMax, speedMin, speedMax}}`。`tools` 只在还没装好时返回（有没有找到 Python 和 uv）。`sources` 是官方模型页地址（页面直接显示）；`bytes` 是模型总大小，`downloaded` 是已经下载的字节数（暂停后接着下时用）。不启动 Python |
| POST /engine/install | – | Job（kind install）：页面的“一键下载”。缺什么装什么——建 `.venv`、装 `engine/requirements.txt`（约 2 GB，来自 PyPI；安装包里已经带了就跳过）、下载模型（约 5 GB）；可重复调用，正在跑时返回那个任务。模型从 `engine/model.json` 里的官方地址下载（Hugging Face、ModelScope）：先试速度用快的，断线、连不上或太慢时自动换另一个；每个文件核对 SHA-256。取消任务（`POST /jobs/:id/cancel`）就是暂停，已下载的部分保留，再调用一次接着下。progress：`{step:'venv'\|'packages'\|'model'\|'verify'\|'done', done, total, bytes?, totalBytes?, speed?（字节/秒）, source?（地址名称）}`。result `{installed, packages, model, ready}` |
| POST /engine/start | – | Job（kind load）：预先加载模型。result `Worker` |
| POST /engine/stop | – | `{worker:Worker}`：结束 Python 进程、释放内存；排队中的合成以 ENGINE_STOPPED 失败 |
| GET /profiles | – | `{profiles:[Profile]}`，先建的在前 |
| POST /profiles | `{name(1–40 字，不能换行), id?, note?(≤200)}` | Profile；不给 id 时生成 `v` + 6 位十六进制 |
| GET /profiles/:id | – | Profile |
| PATCH /profiles/:id | `{name?, note?, text?(要朗读的内容，1–1000 字，换行合成空格)}` | Profile。`text` 只能在生成前改；改了以后要重新录音（改回原文字，之前的录音又能用）。名称和备注随时能改 |
| DELETE /profiles/:id | – | `{deleted, trash:'voice-clone/trash/<时间>-<编号>'}`：移到回收站，不是永久删除 |
| POST /profiles/:id/reference?name=<原文件名> | 请求体是音频文件本身（≤100 MB；mp3/wav/m4a/aac/ogg/flac/webm/mp4/caf/aiff） | Profile：照着已保存的文字念的录音。ffmpeg 去掉首尾静音（-45 dB）、转单声道 48 kHz 16-bit，存为 `reference.wav`。生成前可以重录；还没保存文字时 409 `SCRIPT_REQUIRED`，已生成时 409 `PROFILE_FIXED` |
| POST /profiles/:id/generate | – | Profile（`stage:'fixed'`）：把文字和录音定为固定版本，不占用引擎、马上完成。重复调用结果不变。缺文字 409 `SCRIPT_REQUIRED`，缺录音 409 `REFERENCE_MISSING`，文字改过没重录 409 `REFERENCE_STALE` |
| GET /profiles/:id/reference | 支持 Range | `audio/wav` |
| POST /jobs/speak | `{profile, text, speed?}` | Job（kind speak）：页面试听。result `{file:'<名>.wav', dur, seconds, mode, speed, profile}`；音色没生成（PROFILE_NOT_GENERATED）或引擎没装好（ENGINE_NOT_INSTALLED）时直接 409，不开任务 |
| GET /outputs/:name.wav | 支持 Range | `audio/wav`（试听结果，只留最近 40 个） |
| POST /synthesize | `{profile, text, speed?}` | 200 `audio/wav`（单声道 48 kHz 16-bit），响应头 `x-voice-clone-duration`（秒）、`x-voice-clone-mode`（固定为 ultimate）。给 video-voice 用；调用方断开连接时，还没开始的合成会取消；文件发完即删 |
| GET /jobs/:id · POST /jobs/:id/cancel | – | Job。取消排队中的合成立即生效；正在合成的一句会合成完再丢弃结果 |

- Profile：`{id, name, note, text, reference:{file, dur, originalName, at}\|null, fixedAt, createdAt, updatedAt, voiceId:'clone:<id>', stage, mode:'ultimate'\|null}`。`stage`：`script` 还没写文字、`record` 等录音（或文字改过要重录）、`generate` 可以生成、`fixed` 已生成。`mode` 只在已生成时为 ultimate。2026-12-23 以前建的音色：录音和文字都有的当作已生成（`fixedAt` 取当时的 `updatedAt`）；缺文字的从写文字开始。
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
| SCRIPT_REQUIRED | 409 | 先保存要朗读的内容 |
| REFERENCE_MISSING | 409 | 先录音 |
| REFERENCE_STALE | 409 | 文字改过，照着新的文字重新录 |
| PROFILE_FIXED | 409 | 已生成，文字和录音不能再改；新建一个音色 |
| PROFILE_NOT_GENERATED | 409 | 试听或配音用了没生成的音色：先到素材库 → 音色素材点“生成” |
| ENGINE_NOT_INSTALLED | 409 | 模型还没下载：先点“一键下载” |
| PYTHON_MISSING | 500 | 安装 Python 3.10–3.12（macOS：`brew install python@3.12`）后重试 |
| INSTALL_FAILED / INSTALL_INCOMPLETE | 500 | 看任务日志；网络问题可重试，已完成的步骤不会重做 |
| MODEL_NETWORK | 500 | 两个下载地址都连不上：检查网络或代理后再点一次，已下载的部分接着用 |
| MODEL_CHECKSUM | 500 | 下载的内容核对不上（例如要登录的 Wi-Fi 改了内容）：换个网络再点一次 |
| DISK_FULL | 500 | 磁盘空间不够，message 写明还要多少；腾出空间后再点一次 |
| ENGINE_MISSING / ENGINE_SPAWN_FAILED / ENGINE_CRASHED / ENGINE_STOPPED | 500 / 409 | 引擎没起来或中途退出；message 带 Python 最后几行输出。可重试，下次合成会重新启动 |
| ENGINE_LOAD_TIMEOUT | 504 | 模型加载超过 10 分钟 |
| SPEAK_TIMEOUT | 504 | 一句超过 15 分钟，引擎已停止 |
| SPEAK_FAILED | 500 | 合成失败，原样提示 |
| CANCELLED | – | 任务被取消 |

## 引擎进程协议（内部，`engine/worker.py`）

启动：`.venv/bin/python -I -u engine/worker.py --model data/voice-clone/models/VoxCPM2`，工作目录 `data/voice-clone/`，离线环境变量。stdout 只用于协议，一行一个 JSON：先发 `{type:'ready', device, sample_rate, load_seconds}`；收 `{id, op:'synthesize', text, out, reference_wav, prompt_wav, prompt_text, cfg, steps}`（三项录音和文字缺一不可，缺了报 SPEAK_FAILED），回 `{type:'result', id, out, duration, seconds}` 或 `{type:'error', id, code, message}`；收 `{op:'shutdown'}` 退出。加载失败发 `{type:'fatal', code, message}`。合成参数固定 cfg 2.0、steps 10（VoxCPM2 默认）。

## 调用方

- video-studio：`/voice-clone/*` 原样转发；`/jobs/:id?peer=voice-clone` 查询本服务的任务。
- video-voice：配音时遇到音色 `clone:<编号>` 的句子调 `POST /synthesize`，把 WAV 转成 mp3 写入分集 `audio/`，清单记 `provider:'voice-clone', model:'VoxCPM2'`（见 video-voice CONTRACT.md）。
