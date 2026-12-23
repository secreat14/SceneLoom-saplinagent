# video-studio 运行、部署与回滚

- 环境：随 Saplingagent 应用在用户本机运行（macOS）。项目内 Node 24.21.0（`.runtime/`）。没有第三方依赖，`package-lock.json` 只用于安装器的依赖检查。
- 启动：Saplingagent 的"重启应用"自动发现 `backend/video-studio/server.mjs`；手动启动 `node backend/video-studio/server.mjs`。
- 依赖：video-voice、video-render、video-compose 需同时运行。
- 读取的敏感文件：无（配音密钥只由 video-voice 读取）。
- 部署前检查：确认待交付版本与 `kernel/manifest.json` 版本、来源提交一致；`GET /health` 返回 ready。在工作台能列出 ep01。
- 部署后人工确认：在工作台打开 ep01，下载已有成片或运行"一键出片"，并观看成片。
- 数据备份与恢复：停止应用，备份 `data/video-studio/`。恢复时整体放回。脚本格式 v1，没有自动迁移。
- 回滚：换回上一份经确认的源码快照后重启应用。`data/` 不随代码回滚。
- 不做生产部署，也不上传任何外部平台。
