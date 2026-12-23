# video-render 运行、部署与回滚

- 环境：用户本机 macOS；项目内 Node；`backend/video-render/node_modules`（安装器按 package-lock.json 运行 `npm ci --ignore-scripts`）。系统需要 ffmpeg（含 libx264），以及 Google Chrome 或 Playwright Chromium。
- 启动：自动发现；手动 `node backend/video-render/server.mjs`。
- 读取的敏感文件：无。
- 部署前检查：`GET /info` 能列出 ep01，browser 可用；运行一致性校验（结构关全部通过；像素关在目标机器上首次运行时可能和基线不同，需要人工确认后才能更新基线）。
- 部署后人工确认：对 ep01 生成横、竖屏抽帧并查看；渲染若干分段，确认没有黑帧或错位。
- 回滚：恢复上一版 `scene/` 与 `lib/`，以及 `scene/assets.lock.json`，然后重启。资产或风格回滚后，已渲染的分段需要删除 `render/<format>/` 重新渲染。
- 基线更新（`updateLock`）会改写 `scene/assets.lock.json`，只能在用户确认画面变化后执行。
