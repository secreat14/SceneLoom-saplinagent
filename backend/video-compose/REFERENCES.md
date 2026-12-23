# video-compose 外部来源

| 名称 | 官方网址 | 用途 | 许可/注意 | 适用版本 | 最后核对 | 任务 |
|---|---|---|---|---|---|---|
| FFmpeg | https://ffmpeg.org/ | 拼接、混音、编码、校验 | 使用用户本机已安装的 ffmpeg，应用不随包分发 ffmpeg 二进制；libx264 为 GPL，分发二进制时需另行评估 | 本机实测 9.0.1 | 2026-12-07（本机 `ffmpeg -version`） | TASK-20261207-002 |
| FFmpeg 滤镜文档 | https://ffmpeg.org/ffmpeg-filters.html | loudnorm、amix、adelay、afade、fade | – | – | 未逐项联网核对（实现按本机 ffmpeg 行为验证） | TASK-20261207-002 |
