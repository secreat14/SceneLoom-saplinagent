# video-voice HTTP 契约 v1

2026-12-07，TASK-20261207-002。仅本机回环 `127.0.0.1:$SEED_VIDEO_VOICE_PORT`，只由 video-studio 调用（前端经 studio 的 `/voice/config` 转发）。错误格式 `{error:{service:'video-voice', code, message, detail?}}`。

| 方法 地址 | 输入 | 成功输出 |
|---|---|---|
| GET /health | – | `{ready:true, service:'video-voice'}` |
| GET /usage | – | `{month:'YYYY-MM', current:{ttsCalls, ttsChars, ttsSeconds, musicCalls, musicSeconds}, months:{}, recent:[{at, kind:'tts'\|'music', chars, seconds, episode}]}`（2026-12-09）：只记次数、字数、秒数，不记文本和密钥；文件 `data/video-voice/usage.json`，recent 最多 30 条 |
| POST /plan | `{episodeDir, only?, force?, voice_id?, detail?}`（voice_id、detail 2026-12-17 新增，见文末） | `{lines, todo, chars, ids:[], configured, provider, clone, paid, paidChars}`（2026-12-09；clone/paid/paidChars 2026-12-16 新增：要做的句子里有几句用克隆音色、几句要付费配音及其字数，前端扣费确认按 paid/paidChars）：这一集还要配音几句（判断与 /jobs/synthesize 相同），不调用付费接口。脚本里的无旁白句（台词写了 `hold`，2026-12-11）不算在 `lines` 里，也永远不会被合成。错误：INVALID_PATH 400、SCRIPT_MISSING 404 |
| GET /config | – | `{provider, region, model, configured, regions:{id:{label,base,verified}}, models:[], emotions:[]}` |
| PUT /config | `{region?, model?, apiKey?}`；apiKey 为空表示不修改；model 可以填列表以外的模型名（字母、数字、点、横线、下划线，≤60；2026-12-21，TASK-20261221-004），不合规 400 `INVALID_MODEL`。MiniMax 是否支持要到配音时才知道 | 同 GET |
| DELETE /config | – | 删除密钥文件，返回同 GET |
| POST /jobs/synthesize | `{episodeDir, only?:[句子编号], force?:[句子编号]}`（episodeDir 必须位于 data/video-studio/episodes/ 内） | 202 Job；progress 逐句明细与加载模型阶段见文末（2026-12-17）；result `{lines, synthesized}`（无需重做时不读取密钥）。2026-12-09：`only` 只处理这几句；`force` 里的句子即使没变也重配（扣费）；录音的句子从不重配 |
| POST /recording?episodeDir=&line=&name= | 请求体是音频文件（≤50 MB；mp3/wav/m4a/aac/ogg/flac/webm） | `{line, dur, provider:'recording'}`（2026-12-09）：ffmpeg 转成单声道 32 kHz mp3、去掉首尾静音，存为 `audio/<句子>.mp3`；原来的 AI 配音备份为 `audio/<句子>.ai.mp3`；清单记 `{provider:'recording', ai:备份}`。错误：UNSUPPORTED_AUDIO / INVALID_AUDIO / INVALID_LINE 400、BODY_TOO_LARGE 413 |
| DELETE /recording?episodeDir=&line= | – | `{restored}`：有备份就改回 AI 配音，没有就删掉清单记录（下次重新 AI 配音） |
| POST /jobs/music | `{episodeDir, prompt, model?}`；model 为 `music-3.0`（默认）或 `music-2.6` | 202 Job；result `{file:"bgm/theme-<时间>.mp3", durationMs}`。只保存文件，**不改 bgm.json**。会扣费：只请求一次，不自动重试（2026-12-08，TASK-20261208-001） |
| GET /jobs/:id · POST /jobs/:id/cancel | – | Job |

## 错误码

| code | 处理 |
|---|---|
| TTS_NOT_CONFIGURED | 提示用户在"配音设置"填写自己的 Key |
| TTS_AUTH_FAILED（MiniMax 1004、2049） | Key 无效或过期，重新填写；2049 常见于区域选错（国际站与国内站 Key 不通用） |
| TTS_BALANCE（1008） | 账户余额不足（2026-12-08 国内站实测返回 1008 insufficient balance） |
| TTS_RATE_LIMIT（1002/1039）、TTS_TIMEOUT（1001）、TTS_UNKNOWN（1000） | 自动重试最多 3 次，仍失败则提示稍后再试 |
| TTS_INVALID_TEXT（1042）、TTS_INVALID_PARAMS（2013） | 检查文本和音色设置 |
| TTS_UNREACHABLE | 网络不可达 |
| TTS_FAILED | 其他 HTTP/业务错误，message 中带 HTTP 状态和错误码 |
| MUSIC_NOT_AVAILABLE（2153） | 账户不能用音乐接口（2026-08-20 起只对历史付费用户开放）。2026-12-08 国内站实测返回 HTTP 410、2153。提示用户在 MiniMax Audio 网页生成后放进 bgm/ |
| MUSIC_AUTH_FAILED（1004/2049）、MUSIC_BALANCE（1008）、MUSIC_RATE_LIMIT（1002）、MUSIC_INVALID_TEXT（1026）、MUSIC_INVALID_PARAMS（2013）、MUSIC_UNREACHABLE、MUSIC_FAILED | 音乐生成失败，原样提示；不自动重试 |
| CLONE_UNAVAILABLE（503）/ CLONE_UNREACHABLE（502）/ CLONE_FAILED（2026-12-16） | `clone:` 句子合成失败：voice-clone 没启动（重启应用）或连不上；voice-clone 自己的错误码（PROFILE_NOT_FOUND、PROFILE_NOT_GENERATED、ENGINE_NOT_INSTALLED 等）原样传回 |
| INVALID_REGION / INVALID_MODEL / INVALID_KEY / INVALID_EMOTION / VOICE_ID_MISSING / SCRIPT_MISSING / INVALID_PATH | 输入问题 |

## 上游调用（MiniMax T2A v2）

`POST {base}/v1/t2a_v2`，`Authorization: Bearer <key>`，请求体 `{model, text, stream:false, output_format:'hex', voice_setting:{voice_id, speed, vol, pitch, emotion?}, audio_setting:{sample_rate:32000, bitrate:128000, format:'mp3', channel:1}}`。成功判定：`base_resp.status_code===0` 且 `data.audio` 非空。国际站地址已核实；国内站 `https://api.minimaxi.com`：2026-12-08 实测可连通并完成鉴权（返回余额不足），官方文档页尚未联网核对。

## 上游调用（MiniMax 音乐生成，2026-12-08）

`POST {base}/v1/music_generation`，请求体 `{model, prompt, is_instrumental:true, output_format:"hex", audio_setting:{sample_rate:44100, bitrate:256000, format:"mp3"}}`；返回 `data.audio`（hex）、`extra_info.music_duration`（毫秒）。没有时长参数，曲长由模型决定。官方文档说明 2026-08-20 起付费音乐接口不再面向新用户，free 模型已停止服务。国内站沿用配音的地址 `https://api.minimaxi.com`；国内站文档示例地址是 `https://api.minimax.cn`，两者是否等价未核实。

## 下游调用（voice-clone，2026-12-16）

`POST http://127.0.0.1:$SEED_VOICE_CLONE_PORT/synthesize`，请求体 `{profile, text, speed}`，返回 `audio/wav`；单句超时 20 分钟（含首次加载模型），任务取消时断开连接。见 backend/voice-clone/CONTRACT.md。

配音设置（2026-12-09）：每句的音色、语速、情绪按 这句 > `script.voices[speaker]` > `script.voice` 取值；清单里文字、音色、语速、情绪任一不同就算要重配。

## 逐句配音方案与进度（2026-12-17，TASK-20261217-004）

只追加字段，原有字段和行为不变。

**POST /plan 新增输入**

| 字段 | 类型 | 说明 |
|---|---|---|
| only | 句子编号数组（≤500） | 只看这几句（以前文档写了但没生效，现在生效） |
| force | 句子编号数组（≤500） | 这几句即使没变也算要配（“只重配这一句”）；录音的句子在 force 里也算（与 /jobs/synthesize 相同） |
| voice_id | 字符串 1–100 | 假设 only 里的句子（不给 only 时是整集）都改用这个音色来估算；不改脚本 |
| detail | 布尔 | 为 true 时多返回 items 和 skipped |

**POST /plan 新增输出（detail 为 true）**

- `items:[{id, text, chars, voice_id, speed, emotion, provider:'clone'|'minimax', reason}]`：要配的句子，顺序就是合成顺序。reason：`new`（没配过）/ `missing`（文件丢了）/ `text`（朗读文本变了）/ `voice` / `speed` / `emotion`（设置变了）/ `forced`（指定重配）。
- `skipped:{recording, same}`：考虑范围内保留的用户录音句数、已是最新不用配的句数。

**POST /jobs/synthesize 的 progress**

`{done, total, stage:'loading'|'synth', current:句子编号|null, provider:'clone'|'minimax'|null, finished:[{id, dur, provider}]}`

- 第一句克隆音色开始前，如果 voice-clone 的模型还没加载（`GET /status` 的 worker.state 不是 ready/busy），先调 voice-clone `POST /engine/start` 并等它的任务结束，这段时间 stage 为 `loading`、current 为 null，日志写加载用时；加载失败（如 ENGINE_NOT_INSTALLED）任务直接失败，不开始合成。voice-clone 的 `/status` 读不到时跳过预加载，第一次合成时由 voice-clone 自己加载。
- 每句开始时 stage 为 `synth`、current 为这句；每句完成后 done 加 1，finished 追加 `{id, dur, provider}`。

