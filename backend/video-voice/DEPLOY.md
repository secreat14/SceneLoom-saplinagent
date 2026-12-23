# video-voice 运行、部署与回滚

- 环境：用户本机，项目内 Node，系统 `ffprobe`（随 ffmpeg 安装）。没有第三方 npm 依赖。
- 启动：自动发现；手动 `node backend/video-voice/server.mjs`。
- 读取的敏感文件：`local-secrets/api-keys/tts-minimax.json`（只写路径；由用户在配音设置中填写生成）。
- 部署前检查：`GET /health`；`GET /config` 不含任何密钥字段；交付包中不含 `local-secrets/`、`config/video-voice.json` 以外的个人设置。
- 部署后人工确认：用户填写自己的 Key，对一集运行"配音"，确认 `audio/` 生成且试听正常。这会消耗用户 MiniMax 账户的额度。
- 回滚：恢复上一版源码后重启。已生成的 mp3 和 manifest 保留在 data/ 中。密钥文件不随代码回滚，需要时由用户在页面删除。
- 轮换：用户在 MiniMax 控制台重新生成 Key，再到配音设置粘贴覆盖。
