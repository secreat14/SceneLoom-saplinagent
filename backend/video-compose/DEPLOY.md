# video-compose 运行、部署与回滚

- 环境：用户本机；项目内 Node；系统 ffmpeg/ffprobe（需 libx264、aac）。没有 npm 依赖。
- 启动：自动发现；手动 `node backend/video-compose/server.mjs`。
- 读取的敏感文件：无。
- 部署前检查：`GET /info` 显示 libx264 为 true。
- 部署后人工确认：观看一集成片，检查声音与画面同步、音量、配乐和淡入淡出；查看校验结果。
- 回滚：恢复上一版源码后重启。已生成的成片在 data/ 中保留；需要时重新运行"合成"覆盖。
