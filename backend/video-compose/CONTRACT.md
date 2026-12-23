# video-compose HTTP 契约 v1

2026-12-07，TASK-20261207-002。本机回环，只由 video-studio 调用。错误格式 `{error:{service:'video-compose', code, message}}`；任务失败时 `Job.error.code` 取下表。

| 方法 地址 | 输入 | 成功输出 |
|---|---|---|
| GET /health | – | `{ready:true, service:'video-compose'}` |
| GET /info | – | `{ffmpeg:{available, version, libx264, aac}}` |
| POST /jobs/compose | `{episodeDir, episode, format, renderDir?}`（renderDir：分段登记表所在目录，相对分集目录，默认 `render/<format>`；分镜合成用 `shots/compose/<format>`） | 202 Job；result `{file, srt, bytes, duration, hasBgm}` |
| POST /bed | `{episodeDir}` | 200 `{file:'out/bgm_bed.wav'\|null, plan, log}`：同步生成（或沿用）整集配乐铺底，供分镜试听片段混音。plan = `out/bgm_bed.json` `{key, mode, duration, crossfade, fadeOut, segments:[{file, from, to, pass, start, end}]}`（start/end 为整集时间）。没有 bgm.json 时 file、plan 为 null。错误：INVALID_PATH 400、TIMELINE_MISSING 409、FFMPEG_UNAVAILABLE 503、BGM_MISSING |
| POST /jobs/verify | `{episodeDir, episode, format}` | 202 Job；result `{ok, passed, total, results:[{group, name, ok, detail}]}`，同时写入 `out/<format>/verify.json` |
| GET /jobs/:id · POST /jobs/:id/cancel | – | Job |

2026-12-08（TASK-20261208-001）停用剪辑导出 `/jobs/edit` 和取帧 `/frame`（替代：video-studio 的分镜合成）。

| code | 处理 |
|---|---|
| FFMPEG_UNAVAILABLE | 安装带 libx264 的 ffmpeg（macOS：`brew install ffmpeg`） |
| FFMPEG_FAILED | message 带 ffmpeg 最后 400 字符的错误输出 |
| RENDER_MISSING / SEGMENTS_INCOMPLETE / SEGMENTS_GAP / SEGMENT_MISSING | 先完成或重新运行"渲染" |
| BGM_MISSING | 配乐文件缺失或越界 |
| BGM_TOO_SHORT | 全集一首模式下曲目（或 loop_from 之后的循环段）不超过交叉淡化 + 1 秒，无法循环 |
| VIDEO_MISSING | 校验前先合成 |
| CANCELLED | 用户取消 |
| INVALID_PATH / INVALID_FORMAT / INVALID_EPISODE_ID | 调用错误 |

## 配乐铺底缓存（2026-12-08，TASK-20261208-001）

铺底按配乐指纹缓存：指纹 = bgm.json 内容 + 每个配乐文件的大小和修改时间 + 片长 + 第一句旁白时刻（`contracts/video-bgm.mjs` 的 `bgmKey`，与 video-studio 共用）。指纹没变且 `out/bgm_bed.wav` 在时，合成和 `/bed` 都直接沿用；每次生成都会写 `out/bgm_bed.json`。

## 全集统一配乐（2026-12-08，TASK-20261208-001）

bgm.json 写 `track:{file, from?, to?, loop_from?}` 时整集只用这一首：第 1 遍播 from–to，不够长就从 loop_from（默认 from）到 to 重复，接缝处按 crossfade 秒等功率交叉淡化。遍数 = 1 + ceil((片长 − 第 1 遍长度) / (循环段长度 − crossfade))。plan 增加 `mode: single|chain`，每段带 `pass`（第几遍）。旧写法 `segments` 仍按顺序接力，不重复。

## 全局配乐库与选段（2026-12-09，TASK-20261208-001）

`track.file` 写 `music/<文件>` 时指向全局配乐库 `data/video-studio/music/`（所有分集共用，路径由 `contracts/video-bgm.mjs` 的 `trackPath` 解析并拒绝越界）；`bgm/<文件>` 仍指这一集自己的目录。全集一首且 `from > 0`（用户在长曲子里选了一段）时不去掉开头静音，from 就是原曲时间；曲子从 from 起够长时只播 1 遍，铺底截到片长。

## 第三批：VTT、可开关字幕轨、字幕像素抽查（2026-12-10，TASK-20261208-001）

- 合成同时写 `out/<画幅>/<id>_<画幅>.srt` 和 `.vtt`；双语字幕两行都写进去。返回值增加 `vtt`、`softSubtitles`。
- 时间线 `subtitleStyle.burn === false` 时，成片额外带一条 mov_text 字幕轨（播放器里可开关）。
- `/verify` 输入可带 `subtitlePrimary`（#RRGGBB，字幕主色），用于检查 F：不烧进画面时要求有 mov_text 轨；烧进画面时在最多 3 个时刻比较“没有字幕”和“有字幕”时字幕带的颜色占比，至少一半采样点明显增加才通过。没有配乐共 12 项，有配乐 14 项。

## 无旁白句（2026-12-11，TASK-20261211-009）

- 合成：只摆有配音的句子（时间线 `lines[].audio` 不为 null）。整集都是无旁白句时不做旁白 loudnorm，成片响度由配乐铺底决定：在 bgm.json 里把 `bed_lufs` 设到 −14 左右、`intro_lift_db` 设 0（示例 `sapling-power`）。
- 校验：音画同步只对有配音的句子做；没有配音时这一组换成一条“无旁白分集：没有配音需要对齐”。配乐组的“配乐明显低于人声”换成“无旁白分集：配乐是主声音”（全片去掉首尾各 1 秒，平均高于 −30 dBFS）。
- 配乐铺底会去掉曲子首尾低于 −50 dB 的静音：按鼓点合成的曲子第一拍要在 0 秒有声音，片长不能超过去掉尾部静音后的曲长，否则会触发循环。
