# video-render 服务说明

- 任务：TASK-20261207-002，Claude Code。状态：实现完成；ep01 编排检查通过，横竖屏抽帧已人工查看（AI 读图），整集横屏渲染已跑通（见 TODO）。
- 职责：把 three.js 场景代码按"帧 = t 的纯函数"逐帧确定性渲染为视频分段（无声 H.264，每段 15 秒，可续传），生成抽帧预览，执行分集代码规则检查和全季一致性校验（资产指纹、同帧复现、跨集主角一致）。
- 不负责：配音、时间线计算、混音和成片封装（video-compose）、分集元数据（video-studio）。

## 结构

```text
scene/                three.js 场景源码（被 esbuild 打包后注入无头浏览器）
  engine/             舞台、动画函数、构建工具、字幕叠加、入口（__init/__frameData）
  style/tokens.js     调色板、字体、灯光、机位、字幕版式（横/竖屏）
  assets/             角色与道具注册表（分集只能 makeAssets 取用）
  series/             全季共用：主角、机位、片头、HUD
  episodes/<id>/      每集画面编排：index.js 外壳 + shots/<镜头 id>.js 镜头文件（也支持单文件 <id>.js）
  engine/shots.js     镜头文件的时间窗与按镜头显示/隐藏
  assets.lock.json    资产像素指纹基线
lib/episodes.mjs      分集文件形态（单文件/镜头文件夹）、分集列表、按镜头的场景指纹
lib/bundle.mjs        生成 episodes.gen.js 并打包（被 Git 忽略的生成文件）
lib/browser.mjs       Playwright 浏览器（自带 Chromium，缺失时用系统 Chrome）
lib/render.mjs        分段渲染 → ffmpeg 管道；抽帧
lib/check.mjs         编排规则与一致性校验（也可 `node lib/check.mjs`）
```

## 启动

自动发现，`SEED_VIDEO_RENDER_PORT`；手动 `node backend/video-render/server.mjs`（默认 4520）。`GET /health`。

## 依赖

| 依赖 | 版本 | 原因 |
|---|---|---|
| three | 0.170.0（MIT） | 场景渲染 |
| playwright | 1.65.2（Apache-2.0） | 无头浏览器逐帧截取 |
| esbuild | 0.25.12（MIT） | 打包场景代码 |
| ffmpeg（系统） | 需 libx264；按名字调用，`contracts/video-service.mjs` 启动时在 PATH 末尾补上存在的 /opt/homebrew/bin、/usr/local/bin、/opt/local/bin（2026-12-11，从程序坞启动时 PATH 只有系统目录）；找不到时任务以 FFMPEG_UNAVAILABLE 失败，服务不退出 | 帧 → 分段 mp4 |
| 浏览器 | Playwright Chromium 或系统 Google Chrome | WebGL |

环境变量 `VIDEO_RENDER_GPU=1` 启用硬件加速参数（默认按 SwiftShader 软件渲染参数启动）。注意：使用系统 Chrome 时实测走的是 OpenGL，确定性需要重新确认（见 TODO）。

## 数据

输出写入 `data/video-studio/episodes/<id>/render/<format>/seg_NNN.mp4` 与 `segments.json`、`stills/`；缓存 `.cache/video-render/`。只接受位于 data/video-studio 内的输出路径。

删除分集（2026-12-11，TASK-20261211-008）：video-studio 删除一集时调用 `POST /episodes/:id/trash`，本服务把 `scene/episodes/<id>/`（或 `<id>.js`）移到 video-studio 指定的回收站目录 `data/video-studio/trash/episodes/<时间>-<id>/scene/`，不是永久删除；这一集有渲染任务在跑时拒绝。打包时按现有目录重新生成 `scene/engine/episodes.gen.js`。

## 日志

`logs/video-render/video-render-YYYY-MM-DD.log`，保留 30 天；页面控制台的 error/warning 会转入任务日志（已过滤 ReadPixels 性能提示）。

接口：CONTRACT.md；部署：DEPLOY.md；来源：REFERENCES.md。
