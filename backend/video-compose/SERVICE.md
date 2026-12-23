# video-compose 服务说明

- 任务：TASK-20261207-002，Claude Code。状态：实现完成，用 ep01 横屏实际合成与校验（结果见 TODO）。
- 职责：把渲染分段拼接成完整画面，把逐句配音按时间线混成旁白（adelay + amix + loudnorm −16 LUFS；无旁白句没有声音，整集无旁白时成片响度由配乐铺底决定），叠加按段落生成的配乐铺底，加淡入淡出，输出 H.264/AAC 成片 `out/<format>/<id>_<format>.mp4` 和 SRT 字幕。然后对成片做自动校验（规格、帧数、时长、音画同步、响度、配乐、字幕），结果写入 `verify.json`。
- 不负责：画面渲染、配音、时间线计算。字幕已由 video-render 烧录进画面，SRT 是附带文件。

## 结构

`server.mjs`；`lib/exec.mjs`（异步 ffmpeg/ffprobe，不阻塞事件循环）；`lib/bgm.mjs`（配乐铺底）；`lib/compose.mjs`；`lib/verify.mjs`。

## 启动与依赖

自动发现，`SEED_VIDEO_COMPOSE_PORT`；手动 `node backend/video-compose/server.mjs`（默认 4540）。`GET /health`，`GET /info` 返回 ffmpeg 版本和 libx264 是否可用（ffmpeg 按名字查找；`contracts/video-service.mjs` 启动时会在 PATH 末尾补上存在的 Homebrew 等常见工具目录，2026-12-11）。需要系统 ffmpeg/ffprobe（含 libx264；不要求 libass/drawtext）。没有 npm 依赖。

## 数据与日志

只读写 `data/video-studio/episodes/<id>/` 内的文件，中间文件（narration.wav、video.mp4、`out/bgm_bed.wav`、`.tmp/`）也在分集目录内，成片先写 `.part.mp4` 再改名。日志 `logs/video-compose/video-compose-YYYY-MM-DD.log`，保留 30 天。

已知限制：模板中的"段落边界 PSNR"和"字幕烧录像素检查"两项校验未移植（TODO 记录）。
