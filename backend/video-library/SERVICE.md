# video-library 服务说明

- 任务：TASK-20261207-003，Claude Code。状态：实现完成，本机联调通过（结果见 TODO）。
- 职责：
  - **风格库**：内置风格（`classroom-warm` 默认 + `presets/` 里的三套）和用户自定义风格，支持继承（`base`）、复制、修改、删除。
  - **素材库**：建模资产目录、按风格生成缩略图，以及**素材快照**（2026-12-11）：每个素材单独存档，只保存它自己的源文件（一个素材一个文件）和指纹基线里它的一项，每个素材最多 10 份。交给 AI 修改前、源码变化时（每 5 分钟检查）、恢复前自动保存；可以查看源码、恢复、删除。
  - 旧的"模型包"整包快照不再自动保存，已有数据和接口保留（页面和 MCP 不再使用）。
- 不负责：
  - 渲染。缩略图和读写模型包都由 video-render 执行，见 video-render CONTRACT 的 `/assets`、`/pack`、`/jobs/thumbnails`。
  - 分集使用哪个风格。这个由 video-studio 记在 `script.style`。
- 风格只改颜色、灯光、字体、字幕，不改几何体，所以换风格后角色造型不变，一致性校验的指纹基线也不受影响。

## 结构

- `server.mjs`：路由，以及素材快照自动保存定时器（启动 15 秒后执行一次，之后每 5 分钟一次，只给源码变了的素材存）。
- `lib/store.mjs`：原子写 JSON、移入回收目录。
- `lib/styles.mjs`：风格解析（继承链深度 ≤ 6）、校验、增删改。
- `lib/assets.mjs`：资产目录、缩略图、整包快照（旧）。
- `lib/asset-snaps.mjs`：素材快照（按素材保存、10 份上限、恢复、自动保存）。
- `presets/*.json`：内置风格（只读）。
- 校验规则在共享契约 `contracts/video-style.mjs` 里。

## 启动与依赖

- 启动：自动发现，`SEED_VIDEO_LIBRARY_PORT`；手动运行 `node backend/video-library/server.mjs`（默认 4550）。
- 健康检查：`GET /health`。
- 依赖：video-render（`SEED_VIDEO_RENDER_PORT`）。没有 npm 依赖。

| 依赖 | 用途 | 不可用时 |
|---|---|---|
| video-render `/style/default` | 默认风格的完整取值 | 风格解析失败，`DEPENDENCY_UNAVAILABLE` |
| video-render `/assets`、`/pack`、`PUT /pack`、`/jobs/thumbnails` | 资产目录、模型包读写、缩略图 | 素材库接口失败；自动快照跳过并记 warn |
| video-render `/assets/sources`、`/assets/:name/source`、`PUT /assets/:name/source` | 素材快照读写单个素材的源码 | 素材快照接口失败（`SOURCE_UNAVAILABLE`）；自动保存跳过并记 warn |

## 数据与日志

- 数据：`data/video-studio/library/`
  - `styles/<id>.json`：自定义风格
  - `thumbs/<style>/`：缩略图 PNG 和 `thumbs.json`
  - `asset-snapshots/<素材>/<id>.json`：素材快照（含源码全文），`<id>.png`：当时的缩略图（有才存）
  - `snapshots/<id>/`：旧的整包快照，`meta.json`、`pack.json`，可能还有 `thumbs/`
  - `trash/<kind>/`：删除的风格和快照
- 保留：每个素材最多 10 份快照，超出的最旧一份直接删除；旧的整包快照不再新增，也不自动清理。
- 日志：`logs/video-library/video-library-YYYY-MM-DD.log`，保留 30 天。
